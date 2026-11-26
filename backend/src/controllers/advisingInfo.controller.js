const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const AcademicRecord = require('../models/AcademicRecord');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const BachelorProject = require('../models/BachelorProject'); // req 60
const { HttpError } = require('../middleware/errorHandler');
const { getAllowance, getHoursSummary, isProbation } = require('../services/creditHours');
const ExtraHoursRequest = require('../models/ExtraHoursRequest'); // req 73
const { getWorkflowStatus } = require('../services/workflowStatus');
const { getFinalGrade, isFailingGrade } = require('../services/remainingCourses');
const { getMandatoryCandidates } = require('../services/mandatoryCourses');
const { getCurrentTerm } = require('../services/termService');
const { evaluateBachelorEligibility } = require('../services/bachelorEligibility');
const { isProjectTerm, checkProjectCourses } = require('../services/bachelorProject'); // req 60

// :studentId is the student ID (e.g. 64-10001); a database id also works.
async function findAdvisingStudent(idParam) {
  const filter = { role: 'student', studentType: 'advising' };
  if (mongoose.isValidObjectId(idParam)) filter._id = idParam;
  else filter.studentId = idParam;
  const student = await User.findOne(filter).lean();
  if (!student) throw new HttpError(404, 'Advising student not found');
  return student;
}

// Advising reasons (req 59): probation, more than two failed courses in a season, unattended
// courses, undeclared major, transfer.
async function getAdvisingReasons(student, records) {
  const reasons = [];

  if (isProbation(student)) {
    reasons.push({ code: 'probation', label: 'Probation (GPA 3.70 or above)' });
  }

  const failedPerTerm = new Map();
  for (const record of records) {
    if (record.status !== 'completed' || !record.course) continue;
    if (!isFailingGrade(getFinalGrade(record))) continue;
    const key = String(record.term && record.term._id ? record.term._id : record.term);
    failedPerTerm.set(key, (failedPerTerm.get(key) || 0) + 1);
  }
  if ([...failedPerTerm.values()].some((count) => count > 2)) {
    reasons.push({ code: 'failed', label: 'More than two failed courses in one season' });
  }

  if (!student.major) {
    reasons.push({ code: 'undeclared', label: 'Undeclared CS or DMET major' });
  } else {
    const { unattended } = await getMandatoryCandidates(student, records);
    if (unattended.length) {
      reasons.push({ code: 'unattended', label: `Unattended courses (${unattended.length})` });
    }
  }

  if (student.transferredFrom) {
    reasons.push({ code: 'transfer', label: `Transfer from ${student.transferredFrom}` });
  }

  return reasons;
}

// GET /:studentId  (Advisor / Coordinator / Administrator, req 59)
async function getAdvisingInfo(req, res, next) {
  try {
    const student = await findAdvisingStudent(req.params.studentId);

    const records = await AcademicRecord.find({ student: student._id })
      .populate('course', 'code name creditHours type')
      .populate('term', 'season academicYear')
      .lean();

    let allowance = null;
    try {
      allowance = getAllowance(student);
    } catch {
      allowance = null; // the student has no current semester yet
    }

    const term = await getCurrentTerm();
    const schedule = term
      ? await AdvisingSchedule.findOne({ student: student._id, term: term._id }).select('status updatedAt').lean()
      : null;

    let bachelorProject = { eligible: false, reasons: ['Major is not declared'] };
    if (student.major) {
      const courses = await Course.find({ 'majors.major': student.major }).select('code name type majors').lean();
      bachelorProject = evaluateBachelorEligibility(student, courses, records);
    }

    res.json({
      student: {
        _id: student._id,
        fullName: student.fullName,
        email: student.email,
        studentId: student.studentId,
        major: student.major || null,
        currentSemester: student.currentSemester || null,
        gpa: student.gpa ?? null,
      },
      advisingReasons: await getAdvisingReasons(student, records),
      creditHours: allowance,
      schedule: {
        term: term ? `${term.season} ${term.academicYear}` : null,
        status: schedule ? schedule.status : null,
        workflowStatus: getWorkflowStatus(student, { schedule: schedule ? { state: schedule.status } : null }),
        updatedAt: schedule ? schedule.updatedAt : null,
      },
      bachelorProject,
    });
  } catch (err) {
    next(err);
  }
}

// ---------------------------------------------------------------------------------------------
// Req 60: add the bachelor project to an eligible student's schedule (Winter or Spring)
// ---------------------------------------------------------------------------------------------

async function getEligibility(student) {
  if (!student.major) {
    return { eligible: false, failedCourses: [], notCompletedCourses: [], missingEnglish: [], reasons: ['Major is not declared'] };
  }
  const [records, courses] = await Promise.all([
    AcademicRecord.find({ student: student._id }).populate('course', 'code name creditHours type').lean(),
    Course.find({ 'majors.major': student.major }).select('code name type majors').lean(),
  ]);
  return evaluateBachelorEligibility(student, courses, records);
}

// GET /:studentId/bachelor-project  (Advisor / Coordinator)
// Eligibility, the chosen season, and whether the draft's courses fit the project's limits.
async function getBachelorProject(req, res, next) {
  try {
    const student = await findAdvisingStudent(req.params.studentId);
    const eligibility = await getEligibility(student);

    const term = await getCurrentTerm();
    const schedule = term
      ? await AdvisingSchedule.findOne({ student: student._id, term: term._id })
          .populate('courses.course', 'code name type')
          .lean()
      : null;
    const project = schedule ? await BachelorProject.findOne({ schedule: schedule._id }).lean() : null;

    res.json({
      eligible: eligibility.eligible,
      reasons: eligibility.reasons,
      hasDraft: Boolean(schedule),
      scheduleStatus: schedule ? schedule.status : null,
      version: schedule ? schedule.version : null,
      project: project ? { season: project.season } : null,
      courseCheck: schedule ? checkProjectCourses(schedule.courses.map((c) => c.course).filter(Boolean)) : null,
    });
  } catch (err) {
    next(err);
  }
}

// PUT /:studentId/bachelor-project  body: { season: 'Winter' | 'Spring', version? }  (Advisor / Coordinator)
// Adds the project to the student's open draft, or changes its season.
async function setBachelorProject(req, res, next) {
  try {
    const body = req.body || {};
    const student = await findAdvisingStudent(req.params.studentId);

    if (!isProjectTerm(body.season)) {
      throw new HttpError(400, 'Choose Winter or Spring for the bachelor project');
    }

    const eligibility = await getEligibility(student);
    if (!eligibility.eligible) {
      throw new HttpError(409, `The student is not eligible for the bachelor project: ${eligibility.reasons.join('; ')}`);
    }

    const term = await getCurrentTerm();
    if (!term) throw new HttpError(404, 'No academic term has been set up yet');

    // Only an open draft can change. Bumping the version makes anyone editing a stale copy reload.
    const filter = { student: student._id, term: term._id, status: 'draft' };
    if (Number.isInteger(body.version)) filter.version = body.version;
    const schedule = await AdvisingSchedule.findOneAndUpdate(filter, { $inc: { version: 1 } }, { new: true })
      .select('version')
      .lean();

    if (!schedule) {
      const existing = await AdvisingSchedule.findOne({ student: student._id, term: term._id }).select('status').lean();
      if (!existing) throw new HttpError(404, 'Create a draft schedule for this student first');
      if (existing.status !== 'draft') {
        throw new HttpError(409, `This schedule is ${existing.status}; reopen it before adding the bachelor project`);
      }
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }

    const project = await BachelorProject.findOneAndUpdate(
      { schedule: schedule._id },
      { $set: { student: student._id, season: body.season, addedBy: req.user._id } },
      { upsert: true, new: true }
    ).lean();

    res.json({
      message: `Bachelor project added for ${project.season}`,
      project: { season: project.season },
      version: schedule.version,
    });
  } catch (err) {
    if (err.code === 11000) {
      return next(new HttpError(409, 'The bachelor project was just added. Reload and try again'));
    }
    next(err);
  }
}
// ---------------------------------------------------------------------------------------------
// Req 73: selected, allowed, extra and remaining credit hours while building a schedule
// ---------------------------------------------------------------------------------------------

// GET /schedule/:scheduleId/credit-hours  (Advisor / Coordinator)
// Same counting as M6's schedule validator: selected = credit hours of the draft's courses,
// extra = approved extra-hours requests that are active (paid or deferred).
async function getCreditHours(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.scheduleId)) throw new HttpError(400, 'Invalid schedule id');

    const schedule = await AdvisingSchedule.findById(req.params.scheduleId)
      .populate('courses.course', 'code name creditHours')
      .lean();
    if (!schedule) throw new HttpError(404, 'Schedule not found');

    const student = await User.findById(schedule.student).lean();
    if (!student) throw new HttpError(404, 'Advising student not found');

    const selectedHours = schedule.courses.reduce((sum, c) => sum + ((c.course && c.course.creditHours) || 0), 0);

    const approved = await ExtraHoursRequest.find({ student: student._id, term: schedule.term, status: 'approved' })
      .select('hours settlementStatus')
      .lean();
    const sumHours = (list) => list.reduce((sum, r) => sum + r.hours, 0);
    const extraHours = sumHours(approved.filter((r) => ExtraHoursRequest.ACTIVE_SETTLEMENT_STATUSES.includes(r.settlementStatus)));
    const awaitingPaymentHours = sumHours(approved.filter((r) => r.settlementStatus === 'unpaid'));

    let summary;
    try {
      summary = getHoursSummary(student, { selectedHours, extraHours });
    } catch {
      throw new HttpError(409, 'The student has no current semester, so the allowed hours cannot be calculated');
    }

    res.json({
      ...summary,
      awaitingPaymentHours,
      isProbation: getAllowance(student).isProbation,
      version: schedule.version,
    });
  } catch (err) {
    next(err);
  }
}
module.exports = { getAdvisingInfo, getBachelorProject, setBachelorProject, getCreditHours };
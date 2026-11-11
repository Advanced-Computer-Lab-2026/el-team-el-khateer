const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const AcademicRecord = require('../models/AcademicRecord');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const { HttpError } = require('../middleware/errorHandler');
const { getAllowance, isProbation } = require('../services/creditHours');
const { getWorkflowStatus } = require('../services/workflowStatus');
const { getFinalGrade, isFailingGrade } = require('../services/remainingCourses');
const { getMandatoryCandidates } = require('../services/mandatoryCourses');
const { getCurrentTerm } = require('../services/termService');
const { evaluateBachelorEligibility } = require('../services/bachelorEligibility');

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
// courses, undeclared major, transfer. Everything is calculated except "transfer", which needs
// a stored value (User.transferredFrom).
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

module.exports = { getAdvisingInfo };
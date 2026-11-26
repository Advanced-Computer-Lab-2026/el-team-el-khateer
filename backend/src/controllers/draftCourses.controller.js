//M5:Req 70 draft courses (mmayadarwish)
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Offering = require('../models/Offering');
const Course = require('../models/Course');
const Term = require('../models/Term');
const User = require('../models/User');
const AcademicRecord = require('../models/AcademicRecord');
const { HttpError } = require('../middleware/errorHandler');
const { getFinalGrade, isFailingGrade } = require('../services/remainingCourses');
const { getMandatoryCandidates, checkNonMandatoryAdd } = require('../services/mandatoryCourses');
const { releaseSeat } = require('../services/slotCapacity');
const { getHoursSummary } = require('../services/creditHours');
const BachelorProject = require('../models/BachelorProject');
const { checkProjectCourses, needsExtraHours } = require('../services/bachelorProject');

const COURSE_FIELDS = 'code name creditHours type';

const idOf = (v) => String(v && v._id ? v._id : v);


async function loadOpenDraft(scheduleId) {
  if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
  const schedule = await AdvisingSchedule.findById(scheduleId);
  if (!schedule) throw new HttpError(404, 'Schedule not found');
  return schedule;
}

function requireDraft(schedule) {
  if (schedule.status !== 'draft') {
    throw new HttpError(409, `This schedule is ${schedule.status}; reopen it before editing`);
  }
}

async function findCourse({ courseId, courseCode }) {
  if (courseId) {
    if (!mongoose.isValidObjectId(courseId)) throw new HttpError(400, 'Invalid course id');
    return Course.findById(courseId);
  }
  if (courseCode) {
    const code = String(courseCode).trim().replace(/\s+/g, ' ').toUpperCase();
    return Course.findOne({ code });
  }
  throw new HttpError(400, 'courseId or courseCode is required');
}

// Same rules as Req 70 (eligible courses). Throws HttpError(400) with the reason.
async function assertEligibleNonMandatory(student, course, schedule) {
  const term = await Term.findById(schedule.term).lean();
  if (!term) throw new HttpError(404, 'Academic term not found');

  if (!course.offeringSeasons.includes(term.season)) {
    throw new HttpError(400, `${course.code} is not offered in ${term.season}`);
  }

  const offering = await Offering.findOne({ course: course._id, term: schedule.term, status: 'published' });
  if (!offering) {
    throw new HttpError(400, `${course.code} has no published offering in this term`);
  }
  if (!offering.eligibleGroups.some((g) => g.major === student.major)) {
    throw new HttpError(400, `${course.code} is not offered to ${student.major} students`);
  }

  const records = await AcademicRecord.find({ student: student._id })
    .populate('course', 'code name creditHours type')
    .populate('term', 'season academicYear')
    .lean();

  const passed = new Set();
  for (const r of records) {
    if (r.status === 'completed' && r.course && !isFailingGrade(getFinalGrade(r))) {
      passed.add(idOf(r.course));
    }
  }
  if (passed.has(String(course._id))) {
    throw new HttpError(400, `${course.code} is already completed`);
  }

  const missing = (course.prerequisites || []).filter((p) => !passed.has(String(p)));
  if (missing.length) {
    const codes = (await Course.find({ _id: { $in: missing } }).select('code').lean()).map((c) => c.code);
    throw new HttpError(400, `Prerequisites not met: ${codes.join(', ')}`);
  }

  const { failed = [], unattended = [] } = await getMandatoryCandidates(student, records);
  const mandatoryIds = new Set(
    [...failed, ...unattended].map((x) => idOf(x.course || x))
  );
  if (mandatoryIds.has(String(course._id))) {
    throw new HttpError(400, `${course.code} is mandatory for this student, so it cannot be added as an optional course`);
  }

  return offering;
}

function populated(query) {
  return query.populate('courses.course', COURSE_FIELDS);
}

// Hours on the draft against the student's allowance. null when the student has no current semester yet.
function summarizeHours(student, schedule) {
  const selectedHours = schedule.courses.reduce((sum, c) => sum + ((c.course && c.course.creditHours) || 0), 0);
  try {
    return getHoursSummary(student, { selectedHours });
  } catch {
    return null;
  }
}


// GET /api/draft-courses/:scheduleId
exports.getDraft = async (req, res, next) => {
  try {
    await loadOpenDraft(req.params.scheduleId);
    const schedule = await populated(AdvisingSchedule.findById(req.params.scheduleId)).lean();
    res.json({ schedule });
  } catch (err) {
    next(err);
  }
};

// POST /api/draft-courses/:scheduleId/courses   body: { courseId | courseCode, version? }   (req 71)
exports.addCourse = async (req, res, next) => {
  try {
    const body = req.body || {};
    const schedule = await loadOpenDraft(req.params.scheduleId);
    requireDraft(schedule);

    const course = await findCourse(body);
    if (!course) throw new HttpError(404, 'Course not found');

    if (schedule.courses.some((c) => String(c.course) === String(course._id))) {
      throw new HttpError(409, `${course.code} is already in this draft`);
    }

    const student = await User.findById(schedule.student).lean();
    if (!student || student.role !== 'student' || student.studentType !== 'advising') {
      throw new HttpError(404, 'Advising student not found');
    }

    const offering = await assertEligibleNonMandatory(student, course, schedule);

    // Req 63 (M10): mandatory courses first, and the course must fit in the allowed + extra hours.
    const blocked = await checkNonMandatoryAdd(student, await Term.findById(schedule.term).lean(), schedule, course);
    if (blocked) throw new HttpError(400, blocked);
    
    // Req 60 (M4): with a bachelor project the draft may hold at most 4 courses (2 core, 2 humanities).
    const project = await BachelorProject.findOne({ schedule: schedule._id }).lean();
    if (project) {
      const present = await Course.find({ _id: { $in: schedule.courses.map((c) => c.course) } })
        .select('code name type')
        .lean();
      const check = checkProjectCourses([...present, course]);
      if (!check.valid) throw new HttpError(400, check.errors.join('. '));
    }

    const filter = {
      _id: schedule._id,
      status: 'draft',
      'courses.course': { $ne: course._id },
    };
    if (Number.isInteger(body.version)) filter.version = body.version;

    const updated = await populated(
      AdvisingSchedule.findOneAndUpdate(
        filter,
        {
          $push: {
                   courses: { course: course._id, offering: offering._id, mandatory: false, extraHours: Boolean(project) && needsExtraHours(course), slots: [] },
          },
          $inc: { version: 1 },
        },
        { new: true }
      )
    ).lean();

    if (!updated) {
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }

    // CHECK against develop: the original lines that define `creditHours` and `warning` were missing
    // from the conflicted file. These two are a safe placeholder so the endpoint does not crash.
    const creditHours = summarizeHours(student, updated);
    const warning = '';

    res.status(201).json({
      message: `${course.code} added to the draft.${warning}`,
      creditHours,
      schedule: updated
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/draft-courses/:scheduleId/courses/:courseId   (req 72)
exports.removeCourse = async (req, res, next) => {
  try {
    const { scheduleId, courseId } = req.params;
    if (!mongoose.isValidObjectId(courseId)) throw new HttpError(400, 'Invalid course id');

    const schedule = await loadOpenDraft(scheduleId);
    requireDraft(schedule);

    const entry = schedule.courses.find((c) => String(c.course) === String(courseId));
    if (!entry) throw new HttpError(404, 'This course is not in the draft');
    if (entry.mandatory) {
      throw new HttpError(400, 'Mandatory courses cannot be removed from the draft');
    }

    // Atomic: only removes the course while the draft is still open and the course is non-mandatory.
    const before = await AdvisingSchedule.findOneAndUpdate(
      {
        _id: schedule._id,
        status: 'draft',
        courses: { $elemMatch: { course: courseId, mandatory: false } },
      },
      { $pull: { courses: { course: courseId } }, $inc: { version: 1 } },
      { new: false }
    );
    if (!before) {
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }

    // Free the seats held by the removed course's slots.
    const removed = before.courses.find((c) => String(c.course) === String(courseId));
    let freedSeats = 0;
    for (const slot of removed ? removed.slots : []) {
      if (await releaseSeat(removed.offering, slot.slotId)) freedSeats += 1;
    }

    const updated = await populated(AdvisingSchedule.findById(schedule._id)).lean();
    res.json({ message: 'Course removed from the draft', freedSeats, schedule: updated });
  } catch (err) {
    next(err);
  }
};

// PUT /api/draft-courses/:scheduleId/save   body: { version? }   (req 74)
// Keeps an incomplete schedule as a draft. No completeness checks on purpose.
exports.saveDraft = async (req, res, next) => {
  try {
    const body = req.body || {};
    const schedule = await loadOpenDraft(req.params.scheduleId);
    requireDraft(schedule);

    const filter = { _id: schedule._id, status: 'draft' };
    if (Number.isInteger(body.version)) filter.version = body.version;

    const saved = await populated(
      AdvisingSchedule.findOneAndUpdate(filter, { $inc: { version: 1 } }, { new: true })
    ).lean();

    if (!saved) {
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }
    res.json({ message: 'Draft saved. You can continue editing it later', schedule: saved });
  } catch (err) {
    next(err);
  }
};
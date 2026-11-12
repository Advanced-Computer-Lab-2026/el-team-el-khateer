// Owner: M10 - requirement 64: an advisor requests the removal of a mandatory course with a reason.
// Rules are in services/mandatoryRemovals.js; this file loads data, calls them and saves.
const mongoose = require('mongoose');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const AcademicRecord = require('../models/AcademicRecord');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { getMandatoryCandidates } = require('../services/mandatoryCourses');
const { checkReasons } = require('../services/mandatoryRemovals');
const eventBus = require('../services/eventBus');

const idOf = (v) => String(v && v._id ? v._id : v);

// The draft, its student and term, and each mandatory course with the removal reasons that apply.
async function loadContext(scheduleId) {
  if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
  const schedule = await AdvisingSchedule.findById(scheduleId).populate('courses.course', 'code name').lean();
  if (!schedule) throw new HttpError(404, 'Schedule not found');

  const student = await User.findById(schedule.student).lean();
  if (!student || student.role !== 'student' || student.studentType !== 'advising') {
    throw new HttpError(404, 'Advising student not found');
  }
  const term = await Term.findById(schedule.term).lean();
  if (!term) throw new HttpError(404, 'Academic term not found');

  const records = await AcademicRecord.find({ student: student._id })
    .populate('course', 'code name creditHours type')
    .populate('term', 'season academicYear')
    .lean();
  const { failed, unattended } = await getMandatoryCandidates(student, records);
  const candidates = [...failed, ...unattended];

  // Courses of this term a mandatory course could form a restricted pair with:
  // the other mandatory courses and the courses on the draft.
  const termCourses = new Map();
  for (const c of candidates) termCourses.set(idOf(c._id), { _id: c._id, code: c.code, name: c.name });
  for (const entry of schedule.courses || []) {
    if (entry.course) termCourses.set(idOf(entry.course), { _id: entry.course._id, code: entry.course.code, name: entry.course.name });
  }

  const courses = candidates.map((c) => {
    const others = [...termCourses.values()].filter((o) => idOf(o._id) !== idOf(c._id));
    return { ...c, ...checkReasons(c, records, failed.length, others) };
  });

  return { schedule, student, term, courses };
}

function studentInfo(s) {
  return { _id: s._id, fullName: s.fullName, studentId: s.studentId, major: s.major, currentSemester: s.currentSemester };
}

// GET /api/mandatory-removals/schedule/:scheduleId
// The student's mandatory courses with the removal reasons that apply, and the requests made this term.
exports.getOptions = async (req, res, next) => {
  try {
    const { student, term, courses } = await loadContext(req.params.scheduleId);
    const requests = await MandatoryRemovalRequest.find({ student: student._id, term: term._id })
      .populate('advisor', 'fullName email')
      .sort({ createdAt: -1 })
      .lean();
    res.json({
      student: studentInfo(student),
      term: { _id: term._id, season: term.season, academicYear: term.academicYear },
      courses,
      requests,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/mandatory-removals   body: { scheduleId, courseId, reasonType, pairedCourseId?, note }   (req 64)
exports.createRequest = async (req, res, next) => {
  try {
    const body = req.body || {};
    if (req.user.isInAdvisingSystem === false) {
      throw new HttpError(403, 'You are no longer in the advising system');
    }

    const reasonType = String(body.reasonType || '');
    if (!MandatoryRemovalRequest.REASON_TYPES.includes(reasonType)) {
      throw new HttpError(400, 'Select a valid removal reason');
    }
    const note = String(body.note || '').trim();
    if (!note) throw new HttpError(400, 'Explain the reason for the removal');

    const { schedule, student, term, courses } = await loadContext(body.scheduleId);
    if (!student.isActive) throw new HttpError(400, 'This student account is deactivated');

    const course = courses.find((c) => idOf(c._id) === String(body.courseId));
    if (!course) throw new HttpError(400, 'This course is not one of the student\'s mandatory courses');

    const check = course.reasons[reasonType];
    if (!check.allowed) throw new HttpError(400, `${course.code}: ${check.detail}`);

    let paired = null;
    if (reasonType === 'restricted_pair') {
      paired = course.pairOptions.find((c) => idOf(c._id) === String(body.pairedCourseId));
      if (!paired) throw new HttpError(400, 'Select the CS, Math or Physics course it would be taken with');
    }

    const request = await MandatoryRemovalRequest.create({
      student: student._id,
      advisor: req.user._id,
      term: term._id,
      schedule: schedule._id,
      course: course._id,
      courseCode: course.code,
      courseName: course.name,
      mandatoryReason: course.reason,
      reasonType,
      pairedCourse: paired ? paired._id : undefined,
      pairedCourseCode: paired ? paired.code : undefined,
      note,
      evidence: course.evidence,
    });

    // M2's notification listener tells the coordinators (docs/EVENTS.md, req 120).
    eventBus.emit('mandatory_removal.requested', {
      requestId: String(request._id),
      studentId: String(student._id),
      advisorId: String(req.user._id),
    });

    res.status(201).json({
      message: `Removal of ${course.code} requested. The coordinator will review it.`,
      request,
    });
  } catch (err) {
    if (err.code === 11000) {
      return next(new HttpError(409, 'There is already a pending removal request for this course'));
    }
    next(err);
  }
};

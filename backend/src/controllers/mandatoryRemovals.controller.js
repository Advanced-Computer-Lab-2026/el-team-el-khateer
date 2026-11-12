// Owner: M10 - requirement 64: an advisor requests the removal of a mandatory course with a reason.
//               requirements 65, 66, 67: the coordinator views, searches and filters the requests.
//               requirements 68, 69: the coordinator opens a request and approves or rejects it.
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
const { releaseSeat } = require('../services/slotCapacity');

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

// ---------------------------------------------------------------------------------------------
// Reqs 65-67: the coordinator's list of removal requests.
// ---------------------------------------------------------------------------------------------

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const LIST_POPULATE = [
  { path: 'student', select: 'fullName studentId email major currentSemester' },
  { path: 'advisor', select: 'fullName email' },
  { path: 'term', select: 'season academicYear' },
];

// Turns the query string into a Mongo filter. Unknown values are rejected instead of silently ignored.
async function buildListFilter(query) {
  const filter = {};

  // Req 66: one search box for student ID, course code, or the advisor's name or GUC email.
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: 'i' };
    const [students, advisors] = await Promise.all([
      User.find({ role: 'student', studentId: pattern }).select('_id'),
      User.find({ role: 'advisor', $or: [{ fullName: pattern }, { email: pattern }] }).select('_id'),
    ]);
    filter.$or = [
      { student: { $in: students.map((s) => s._id) } },
      { advisor: { $in: advisors.map((a) => a._id) } },
      { courseCode: { $regex: escapeRegex(search.replace(/\s+/g, ' ')), $options: 'i' } },
    ];
  }

  // Req 67: advisor, request status, submission date (from / to, both inclusive).
  if (query.advisor) {
    if (!mongoose.isValidObjectId(query.advisor)) throw new HttpError(400, 'Invalid advisor');
    filter.advisor = query.advisor;
  }
  if (query.status) {
    if (!MandatoryRemovalRequest.STATUSES.includes(query.status)) {
      throw new HttpError(400, `Status must be one of: ${MandatoryRemovalRequest.STATUSES.join(', ')}`);
    }
    filter.status = query.status;
  }
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) {
      if (!DATE.test(query.from)) throw new HttpError(400, 'From date must look like 2026-11-01');
      filter.createdAt.$gte = new Date(`${query.from}T00:00:00`);
    }
    if (query.to) {
      if (!DATE.test(query.to)) throw new HttpError(400, 'To date must look like 2026-11-30');
      filter.createdAt.$lte = new Date(`${query.to}T23:59:59.999`);
    }
    if (filter.createdAt.$gte && filter.createdAt.$lte && filter.createdAt.$gte > filter.createdAt.$lte) {
      throw new HttpError(400, 'The from date must be before the to date');
    }
  }

  return filter;
}

// GET /api/mandatory-removals?search=&advisor=&status=&from=&to=   (reqs 65, 66, 67)
// Newest submission first. Also returns the values the filter dropdowns need.
exports.listRequests = async (req, res, next) => {
  try {
    const filter = await buildListFilter(req.query);
    const [requests, advisorIds] = await Promise.all([
      MandatoryRemovalRequest.find(filter).populate(LIST_POPULATE).sort({ createdAt: -1 }).lean(),
      MandatoryRemovalRequest.distinct('advisor'),
    ]);
    const advisors = await User.find({ _id: { $in: advisorIds } }).select('fullName email').sort({ fullName: 1 }).lean();

    res.json({
      requests,
      filters: { advisors, statuses: MandatoryRemovalRequest.STATUSES },
    });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------------------------
// Reqs 68-69: the details of one request, and the coordinator's decision.
// ---------------------------------------------------------------------------------------------

const DECISIONS = ['approved', 'rejected'];
const DETAIL_POPULATE = [
  { path: 'student', select: 'fullName studentId email major currentSemester gpa academicStanding' },
  { path: 'advisor', select: 'fullName email' },
  { path: 'decidedBy', select: 'fullName email' },
  { path: 'term', select: 'season academicYear' },
  { path: 'course', select: 'code name creditHours type' },
  { path: 'pairedCourse', select: 'code name' },
];

// GET /api/mandatory-removals/:id   (req 68)
exports.getRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');
    const request = await MandatoryRemovalRequest.findById(req.params.id).populate(DETAIL_POPULATE).lean();
    if (!request) throw new HttpError(404, 'Removal request not found');
    res.json({ request });
  } catch (err) {
    next(err);
  }
};

// Approval also takes the course out of the student's unprocessed draft for that term (req 69).
// Returns the course codes removed and the seats freed.
async function removeFromUnprocessedDraft(request) {
  const schedule = await AdvisingSchedule.findOne({
    student: request.student,
    term: request.term,
    status: { $ne: 'processed' },
    'courses.course': request.course,
  });
  if (!schedule) return { removedFromDraft: false, freedSeats: 0 };

  const before = await AdvisingSchedule.findOneAndUpdate(
    { _id: schedule._id, status: { $ne: 'processed' }, 'courses.course': request.course },
    { $pull: { courses: { course: request.course } }, $inc: { version: 1 } },
    { new: false }
  );
  if (!before) return { removedFromDraft: false, freedSeats: 0 };

  const entry = before.courses.find((c) => String(c.course) === String(request.course));
  let freedSeats = 0;
  for (const slot of entry ? entry.slots : []) {
    if (await releaseSeat(entry.offering, slot.slotId)) freedSeats += 1;
  }
  return { removedFromDraft: true, freedSeats };
}

// PATCH /api/mandatory-removals/:id/decision   body: { decision: 'approved' | 'rejected', note }   (req 69)
// Approval removes the course from the mandatory list and any unprocessed draft. Rejection leaves it mandatory.
exports.decideRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');
    const body = req.body || {};
    const decision = body.decision;
    if (!DECISIONS.includes(decision)) throw new HttpError(400, "Decision must be 'approved' or 'rejected'");
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note) throw new HttpError(400, 'Please write a response note');
    if (note.length > 1000) throw new HttpError(400, 'The response note must be at most 1000 characters');

    const request = await MandatoryRemovalRequest.findById(req.params.id);
    if (!request) throw new HttpError(404, 'Removal request not found');
    if (request.status !== 'pending') {
      throw new HttpError(409, `This request is already ${request.status}; only pending requests can be decided`);
    }

    // Only a request that is still pending is changed, so two decisions at the same moment cannot both win.
    const updated = await MandatoryRemovalRequest.findOneAndUpdate(
      { _id: request._id, status: 'pending' },
      { $set: { status: decision, responseNote: note, decidedBy: req.user._id, decidedAt: new Date() } },
      { new: true }
    );
    if (!updated) throw new HttpError(409, 'This request was changed by someone else. Reload and try again.');

    const draft = decision === 'approved'
      ? await removeFromUnprocessedDraft(updated)
      : { removedFromDraft: false, freedSeats: 0 };

    // M2's notification listener tells the advisor (docs/EVENTS.md).
    eventBus.emit('mandatory_removal.decided', {
      requestId: String(updated._id),
      studentId: String(updated.student),
      advisorId: String(updated.advisor),
      decision,
    });

    const result = await MandatoryRemovalRequest.findById(updated._id).populate(DETAIL_POPULATE).lean();
    const message = decision === 'approved'
      ? `Approved. ${updated.courseCode} is no longer mandatory${draft.removedFromDraft ? ' and was removed from the draft' : ''}.`
      : `Rejected. ${updated.courseCode} stays mandatory.`;
    res.json({ message, request: result, ...draft });
  } catch (err) {
    next(err);
  }
};

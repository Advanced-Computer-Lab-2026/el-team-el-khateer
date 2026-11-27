// Owner: M3 - requirement 109: the coordinator approves or rejects an exit-exam request with a response note.
// Approval lets the course be represented by an exit exam in the graduation plan (M10 req 103, M3 req 107).
// Rejection means the advisor must place the course in a valid term (or request again, req 108).
const mongoose = require('mongoose');
const ExitExamRequest = require('../models/ExitExamRequest');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { getFailedRemainingCourses } = require('./exitExams.controller');
const eventBus = require('../services/eventBus');

const DECISIONS = ['approved', 'rejected'];
const ALL = 'all';
const MAX_NOTE = 1000;

const POPULATE = [
  { path: 'student', select: 'fullName studentId major currentSemester' },
  { path: 'advisor', select: 'fullName email' },
  { path: 'decidedBy', select: 'fullName' },
];

// What the coordinator's page shows for each request.
function toView(request) {
  return {
    _id: request._id,
    student: request.student, // populated: fullName, studentId, major, currentSemester
    advisor: request.advisor, // populated: fullName, email
    courseCode: request.courseCode,
    courseName: request.courseName,
    failedGrade: request.failedGrade,
    reason: request.reason,
    status: request.status,
    decisionNote: request.decisionNote || null,
    decidedBy: request.decidedBy || null, // populated: fullName
    decidedAt: request.decidedAt || null,
    createdAt: request.createdAt,
  };
}

// GET /api/exit-exam-decisions?status=pending|approved|rejected|all   (default: pending)
// The requests to review, newest first, and how many there are in each status (for the tabs).
exports.listRequests = async (req, res, next) => {
  try {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : 'pending';
    if (status !== ALL && !ExitExamRequest.STATUSES.includes(status)) {
      throw new HttpError(400, `Status must be one of: ${[...ExitExamRequest.STATUSES, ALL].join(', ')}`);
    }
    const filter = status === ALL ? {} : { status };

    const [requests, grouped] = await Promise.all([
      ExitExamRequest.find(filter).populate(POPULATE).sort({ createdAt: -1 }).lean(),
      ExitExamRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const counts = { pending: 0, approved: 0, rejected: 0, all: 0 };
    for (const g of grouped) {
      counts[g._id] = g.count;
      counts.all += g.count;
    }

    res.json({ status, counts, requests: requests.map(toView) });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/exit-exam-decisions/:id/decision   (req 109)
// body: { decision: 'approved' | 'rejected', note }
exports.decideRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');
    const body = req.body || {};
    const decision = body.decision;
    if (!DECISIONS.includes(decision)) throw new HttpError(400, "Decision must be 'approved' or 'rejected'");
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note) throw new HttpError(400, 'Please write a response note');
    if (note.length > MAX_NOTE) throw new HttpError(400, `The response note must be at most ${MAX_NOTE} characters`);

    const request = await ExitExamRequest.findById(req.params.id);
    if (!request) throw new HttpError(404, 'Exit-exam request not found');
    if (request.status !== 'pending') {
      throw new HttpError(409, `This request is already ${request.status}; only pending requests can be decided`);
    }

    // Before approving, the course must still be the student's only remaining failed course
    // (the student may have passed it in a makeup, or failed another course, since the request).
    if (decision === 'approved') {
      const student = await User.findById(request.student);
      if (!student) throw new HttpError(409, 'Cannot approve: the student no longer exists. You can reject it instead.');
      const failed = await getFailedRemainingCourses(student);
      const stillOnlyFailed = failed.length === 1 && String(failed[0]._id) === String(request.course);
      if (!stillOnlyFailed) {
        const now = failed.length === 0 ? 'no remaining failed course' : `${failed.length} remaining failed course(s): ${failed.map((c) => c.code).join(', ')}`;
        throw new HttpError(
          409,
          `Cannot approve: ${request.courseCode} is no longer the student's only remaining failed course (the student now has ${now}). You can reject it instead.`
        );
      }
    }

    // Only a request that is still pending is changed, so two decisions at the same moment cannot both win.
    const updated = await ExitExamRequest.findOneAndUpdate(
      { _id: request._id, status: 'pending' },
      { $set: { status: decision, decisionNote: note, decidedBy: req.user._id, decidedAt: new Date() } },
      { new: true }
    )
      .populate(POPULATE)
      .lean();
    if (!updated) throw new HttpError(409, 'This request was decided by someone else. Reload and try again.');

    // M2's notification listener tells the student and the advisor (docs/EVENTS.md).
    eventBus.emit('exit_exam.decided', {
      requestId: updated._id,
      studentId: request.student,
      advisorId: request.advisor,
      decision,
      // Extra fields for the notification text (notificationService EXIT_EXAM_DECISION).
      courseCode: updated.courseCode,
      note,
    });

    res.json(toView(updated));
  } catch (err) {
    next(err);
  }
};
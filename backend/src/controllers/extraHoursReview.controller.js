// Owner: M2 - requirements 84, 85, 86: the coordinator views, searches and filters extra-hours requests.
// Requirement 87: the coordinator approves or rejects a request with a response note.
const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const User = require('../models/User');
const Term = require('../models/Term');
const { HttpError } = require('../middleware/errorHandler');
const rules = require('../services/extraHoursRules');
const { describeEligibility } = rules;
const { loadContext } = require('./extraHours.controller');
const eventBus = require('../services/eventBus');

const DECISIONS = ['approved', 'rejected'];

const NO_OPTION = 'none'; // filter value for "the student has not chosen how to settle yet"

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const POPULATE = [
  { path: 'student', select: 'fullName studentId email major currentSemester gpa academicStanding' },
  { path: 'advisor', select: 'fullName email' },
  { path: 'decidedBy', select: 'fullName email' },
  { path: 'term', select: 'season academicYear' },
];

// Turns the query string into a Mongo filter. Unknown values are rejected instead of silently ignored.
async function buildFilter(query) {
  const filter = {};

  // Req 85: search by student ID (GUC ID such as 64-10001, partial, e.g. "10001").
  const search = typeof query.studentId === 'string' ? query.studentId.trim() : '';
  if (search) {
    const students = await User.find({
      role: 'student',
      studentId: { $regex: escapeRegex(search), $options: 'i' },
    }).select('_id');
    filter.student = { $in: students.map((s) => s._id) };
  }

  // Req 86: requesting advisor, coordinator decision, settlement option, settlement status.
  if (query.advisor) {
    if (!mongoose.isValidObjectId(query.advisor)) throw new HttpError(400, 'Invalid advisor');
    filter.advisor = query.advisor;
  }
  if (query.decision) {
    if (!ExtraHoursRequest.STATUSES.includes(query.decision)) {
      throw new HttpError(400, `Decision must be one of: ${ExtraHoursRequest.STATUSES.join(', ')}`);
    }
    filter.status = query.decision;
  }
  if (query.settlementOption) {
    const options = [...ExtraHoursRequest.SETTLEMENT_OPTIONS, NO_OPTION];
    if (!options.includes(query.settlementOption)) {
      throw new HttpError(400, `Settlement option must be one of: ${options.join(', ')}`);
    }
    filter.settlementOption = query.settlementOption === NO_OPTION ? null : query.settlementOption;
  }
  if (query.settlementStatus) {
    if (!ExtraHoursRequest.SETTLEMENT_STATUSES.includes(query.settlementStatus)) {
      throw new HttpError(400, `Settlement status must be one of: ${ExtraHoursRequest.SETTLEMENT_STATUSES.join(', ')}`);
    }
    filter.settlementStatus = query.settlementStatus;
  }

  return filter;
}

// One request with everything req 84 asks for, plus its eligibility checks.
function withEligibility(request) {
  const json = request.toJSON();
  json.eligibility = describeEligibility(json);
  return json;
}

// GET /api/extra-hours-review?studentId=&advisor=&decision=&settlementOption=&settlementStatus=
// Reqs 84, 85, 86. Newest submission first. Also returns the values the filter dropdowns need.
exports.listRequests = async (req, res, next) => {
  try {
    const filter = await buildFilter(req.query);

    const [requests, advisorIds] = await Promise.all([
      ExtraHoursRequest.find(filter).populate(POPULATE).sort({ createdAt: -1 }),
      ExtraHoursRequest.distinct('advisor'),
    ]);
    const advisors = await User.find({ _id: { $in: advisorIds } }).select('fullName email').sort({ fullName: 1 });

    res.json({
      requests: requests.map(withEligibility),
      filters: {
        advisors,
        decisions: ExtraHoursRequest.STATUSES,
        settlementOptions: [...ExtraHoursRequest.SETTLEMENT_OPTIONS, NO_OPTION],
        settlementStatuses: ExtraHoursRequest.SETTLEMENT_STATUSES,
      },
    });
  } catch (err) {
    next(err);
  }
};

// Req 87: before approving, confirm the eligibility rules against the student's CURRENT situation
// (they may have gone on probation, or other extra hours may have been approved since) and the itemized cost.
async function confirmForApproval(request) {
  const [student, term] = await Promise.all([User.findById(request.student), Term.findById(request.term)]);
  if (!student || student.role !== 'student' || student.studentType !== 'advising') {
    return ['The student is no longer an advising student.'];
  }
  if (!student.isActive) return ['The student account is deactivated.'];
  if (!term) return ['The academic term of this request no longer exists.'];
  if (!Number.isFinite(student.currentSemester)) return ["The student's current semester is not set."];

  const { limit, alreadyRequested } = await loadContext(student, term, { excludeRequestId: request._id });
  return [
    ...rules.checkRequest({ limit, alreadyRequested, hours: request.hours }),
    ...rules.confirmCost(request),
  ];
}

// PATCH /api/extra-hours-review/:id/decision   body: { decision: 'approved' | 'rejected', note }   (req 87)
// Approval only makes the request payable (settlementStatus 'unpaid'). It does NOT activate the hours
// and does NOT touch the student's schedule: that happens after the student pays or defers (reqs 91, 92).
exports.decideRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');
    const body = req.body || {};
    const decision = body.decision;
    if (!DECISIONS.includes(decision)) throw new HttpError(400, "Decision must be 'approved' or 'rejected'");
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note) throw new HttpError(400, 'Please write a response note');
    if (note.length > 1000) throw new HttpError(400, 'The response note must be at most 1000 characters');

    const request = await ExtraHoursRequest.findById(req.params.id);
    if (!request) throw new HttpError(404, 'Extra-hours request not found');
    if (request.status !== 'pending') {
      throw new HttpError(409, `This request is already ${request.status}; only pending requests can be decided`);
    }

    if (decision === 'approved') {
      const errors = await confirmForApproval(request);
      if (errors.length) throw new HttpError(409, `Cannot approve: ${errors.join(' ')} You can reject it instead.`);
    }

    // Only a request that is still pending is changed, so two decisions (or a decision and a
    // withdrawal) at the same moment cannot both win.
    const update = {
      status: decision,
      decisionNote: note,
      decidedBy: req.user._id,
      decidedAt: new Date(),
      ...(decision === 'approved' ? { settlementStatus: 'unpaid' } : {}),
    };
    const updated = await ExtraHoursRequest.findOneAndUpdate(
      { _id: request._id, status: 'pending' },
      { $set: update },
      { new: true }
    ).populate(POPULATE);
    if (!updated) throw new HttpError(409, 'This request was changed by someone else. Reload and try again.');

    // M2's notification listener tells the student (docs/EVENTS.md).
    eventBus.emit('extrahours.decided', {
      requestId: String(updated._id),
      studentId: String(updated.student._id),
      decision,
    });

    res.json({ request: withEligibility(updated) });
  } catch (err) {
    next(err);
  }
};

// GET /api/extra-hours-review/:id   (req 84: the details of one request)
exports.getRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');
    const request = await ExtraHoursRequest.findById(req.params.id).populate(POPULATE);
    if (!request) throw new HttpError(404, 'Extra-hours request not found');
    res.json({ request: withEligibility(request) });
  } catch (err) {
    next(err);
  }
};

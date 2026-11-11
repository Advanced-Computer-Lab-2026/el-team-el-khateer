// Owner: M2 - requirements 84, 85, 86: the coordinator views, searches and filters extra-hours requests.
// Req 87 (approve / reject) is added to this file in feature/extra-hours-decision.
const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { describeEligibility } = require('../services/extraHoursRules');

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

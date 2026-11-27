const mongoose = require('mongoose');

const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

const { ADVISING_STATUSES, BLOCKING_STEP_LIST } = require('../services/workflowStatus');
const { withWorkflow } = require('../services/workflowFacts');
const { ADVISING_REASONS, loadAdvisingReasonCodes } = require('../services/advisingReasons');
const { REQUEST_TYPES, TYPE_VALUES, loadPendingRequests } = require('../services/pendingWork');

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET /filter-options - the values the Advising Students filters offer (req 52)
function getFilterOptions(req, res) {
  res.json({
    advisingReasons: ADVISING_REASONS,
    pendingRequestTypes: REQUEST_TYPES,
    workflowStatuses: ADVISING_STATUSES,
    blockingSteps: BLOCKING_STEP_LIST,
  });
}

async function listAdvisingStudents(req, res, next) {
  try {
    const {
      search,
      advisor,
      major,
      advisingReason,
      pendingRequest,
      workflowStatus,
      blockingStep,
    } = req.query;

    if (advisingReason && !ADVISING_REASONS.some((r) => r.value === advisingReason)) {
      throw new HttpError(400, 'Unknown advising reason');
    }
    if (pendingRequest && !TYPE_VALUES.includes(pendingRequest)) {
      throw new HttpError(400, 'Unknown pending-request type');
    }

    const query = {
      role: 'student',
      studentType: 'advising',
    };

    // Req 51: search by student ID, full name, or GUC email
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');

      query.$or = [
        { studentId: rx },
        { fullName: rx },
        { email: rx },
      ];
    }

    // Req 52: filter by advisor
    if (advisor) {
      if (!mongoose.isValidObjectId(advisor)) {
        return res.json([]);
      }

      query.advisor = advisor;
    }

    // Req 52: filter by major
    if (major) {
      query.major = major;
    }

    let students = await User.find(query)
      .select(
        'fullName email studentId studentType major currentSemester gpa academicStanding transferredFrom advisor isActive updatedAt'
      )
      .populate('advisor', 'fullName email')
      .sort({ studentId: 1 })
      .lean();

    // Req 52: advising reason, worked out by the same rules as the advising information panel
    if (advisingReason) {
      const codesById = await loadAdvisingReasonCodes(students);
      students = students.filter((s) => (codesById.get(String(s._id)) || []).includes(advisingReason));
    }

    // Req 52: pending-request type (a request of that type is waiting for a decision)
    const pending = await loadPendingRequests({ studentIds: students.map((s) => s._id) });
    const typesById = new Map();
    for (const item of pending) {
      if (!typesById.has(item.student)) typesById.set(item.student, new Set());
      typesById.get(item.student).add(item.type);
    }
    if (pendingRequest) {
      students = students.filter((s) => (typesById.get(String(s._id)) || new Set()).has(pendingRequest));
    }

    // Reqs 50, 52: status, blocking step and last update are calculated, then filtered
    let data = (await withWorkflow(students)).map((s) => ({
      ...s,
      pendingRequestTypes: TYPE_VALUES.filter((t) => (typesById.get(String(s._id)) || new Set()).has(t)),
    }));

    if (workflowStatus) {
      data = data.filter((student) => student.workflowStatus === workflowStatus);
    }

    if (blockingStep) {
      data = data.filter((student) => student.blockingStep === blockingStep);
    }

    res.json(data);
  } catch (err) {
    next(err);
  }
}

// Req 53: view an advising student's details
async function getAdvisingStudent(req, res, next) {
  try {
    const { studentId } = req.params;

    const student = await User.findOne({
      studentId,
      role: 'student',
      studentType: 'advising',
    })
      .select(
        'fullName email studentId studentType faculty major currentSemester studyGroup gpa academicStanding probationCount consecutiveProbationSemesters advisor isActive updatedAt'
      )
      .populate('advisor', 'fullName email')
      .lean();

    if (!student) {
      return res.status(404).json({
        message: 'Advising student not found',
      });
    }

    const [withStatus] = await withWorkflow([student]);

    res.json(withStatus);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getFilterOptions,
  listAdvisingStudents,
  getAdvisingStudent,
};
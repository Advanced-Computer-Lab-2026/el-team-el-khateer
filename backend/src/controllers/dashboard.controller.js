// Req 122: Coordinator pending-work dashboard. Every student's calculated Workflow Status and
// Blocking Step, the requests waiting for a decision, and the open / completed normal-student swaps.
// Read-only: statuses are derived (services/workflowFacts.js) and cannot be changed here.
const User = require('../models/User');
const SwapRequest = require('../models/SwapRequest');
const Term = require('../models/Term');
const { getCurrentTerm } = require('../services/termService');
const { withWorkflow } = require('../services/workflowFacts');
const { WORKFLOW_STATUSES } = require('../services/workflowStatus');
const { REQUEST_TYPES, loadPendingRequests } = require('../services/pendingWork');

const groupText = (g) => (g ? `${g.major} sem ${g.semester}, group ${g.studyGroup}` : '-');

async function loadSwaps(currentTerm) {
  const termName = currentTerm ? `${currentTerm.season} ${currentTerm.academicYear}` : null;
  const filter = { status: { $in: ['Open', 'Completed'] } };
  if (termName) filter.term = termName;

  const [swaps, terms] = await Promise.all([
    SwapRequest.find(filter)
      .sort({ updatedAt: -1 })
      .populate('requester', 'fullName studentId')
      .populate('completedBy', 'fullName studentId')
      .populate('currentGroup', 'major semester studyGroup')
      .populate('desiredGroups', 'major semester studyGroup')
      .lean(),
    Term.find().select('season academicYear swapDeadline').lean(),
  ]);

  const deadline = new Map(terms.map((t) => [`${t.season} ${t.academicYear}`, new Date(t.swapDeadline).getTime()]));
  const now = Date.now();
  const rows = swaps
    // An Open request past its swap deadline is Expired, not open work
    .filter((s) => !(s.status === 'Open' && deadline.get(s.term) && deadline.get(s.term) < now))
    .map((s) => ({
      _id: s._id,
      status: s.status,
      term: s.term,
      requester: s.requester || null,
      completedBy: s.completedBy || null,
      currentGroup: groupText(s.currentGroup),
      desiredGroups: (s.desiredGroups || []).map(groupText),
      createdAt: s.createdAt,
      completedAt: s.completedAt || null,
    }));
  return { open: rows.filter((r) => r.status === 'Open'), completed: rows.filter((r) => r.status === 'Completed') };
}

// GET /api/dashboard/pending-work  (Coordinator; Administrator read-only)
async function getPendingWork(req, res, next) {
  try {
    const currentTerm = await getCurrentTerm();
    const users = await User.find({ role: 'student' })
      .select('fullName email studentId studentType major currentSemester advisor isActive updatedAt')
      .populate('advisor', 'fullName email')
      .sort({ studentId: 1 })
      .lean();

    const [students, pending, swaps] = await Promise.all([
      withWorkflow(users),
      loadPendingRequests(),
      loadSwaps(currentTerm),
    ]);

    const byId = new Map(students.map((s) => [String(s._id), s]));
    const requests = pending
      .filter((r) => byId.has(r.student))
      .map((r) => ({ ...r, studentRef: byId.get(r.student) }))
      .map(({ studentRef: s, ...r }) => ({
        ...r,
        student: { _id: s._id, fullName: s.fullName, studentId: s.studentId, studentType: s.studentType, advisor: s.advisor || null },
      }))
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)); // longest waiting first

    const requestsByStudent = new Map();
    for (const r of requests) {
      const key = String(r.student._id);
      if (!requestsByStudent.has(key)) requestsByStudent.set(key, []);
      requestsByStudent.get(key).push({ type: r.type, id: r.id, summary: r.summary, path: r.path, createdAt: r.createdAt });
    }

    const rows = students.map((s) => ({ ...s, pendingRequests: requestsByStudent.get(String(s._id)) || [] }));

    const count = (list, keyOf) => list.reduce((acc, item) => ({ ...acc, [keyOf(item)]: (acc[keyOf(item)] || 0) + 1 }), {});
    res.json({
      term: currentTerm ? `${currentTerm.season} ${currentTerm.academicYear}` : null,
      requestTypes: REQUEST_TYPES,
      workflowStatuses: WORKFLOW_STATUSES,
      counts: {
        students: rows.length,
        byStudentType: count(rows, (s) => s.studentType),
        byWorkflowStatus: count(rows, (s) => s.workflowStatus),
        pendingRequests: requests.length,
        byRequestType: count(requests, (r) => r.type),
        openSwaps: swaps.open.length,
        completedSwaps: swaps.completed.length,
      },
      students: rows,
      requests,
      swaps,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getPendingWork };

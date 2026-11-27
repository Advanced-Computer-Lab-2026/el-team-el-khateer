// Requests that are waiting for someone to act (reqs 52, 122): one flat list across the request
// models, so the Advising Students filter and the Coordinator dashboard agree on what is pending.
const SlotChangeRequest = require('../models/SlotChangeRequest');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const ExitExamRequest = require('../models/ExitExamRequest');

// The Graduation Plan model is built in parallel; a missing model counts as no pending plans.
function loadModel(path) {
  try {
    return require(path);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') return null;
    throw err;
  }
}

const REQUEST_TYPES = [
  { value: 'slot_change', label: 'Slot-change request' },
  { value: 'extra_hours', label: 'Extra-hours request' },
  { value: 'mandatory_removal', label: 'Mandatory-course removal' },
  { value: 'exit_exam', label: 'Exit-exam request' },
  { value: 'graduation_plan', label: 'Graduation plan' },
];
const TYPE_VALUES = REQUEST_TYPES.map((t) => t.value);

const idOf = (v) => String(v && v._id ? v._id : v);

// Each item: { type, id, student, createdAt, summary, path }. `studentIds` limits it to those students.
async function loadPendingRequests({ studentIds } = {}) {
  const scope = studentIds ? { student: { $in: studentIds } } : {};
  const GraduationPlan = loadModel('../models/GraduationPlan');

  const [slotChanges, extraHours, removals, exitExams, plans] = await Promise.all([
    SlotChangeRequest.find({ ...scope, status: 'pending' }).select('student course componentType createdAt').populate('course', 'code').lean(),
    ExtraHoursRequest.find({ ...scope, status: 'pending' }).select('student hours amount currency createdAt').lean(),
    MandatoryRemovalRequest.find({ ...scope, status: 'pending' }).select('student courseCode createdAt').lean(),
    ExitExamRequest.find({ ...scope, status: 'pending' }).select('student courseCode createdAt').lean(),
    GraduationPlan ? GraduationPlan.find({ ...scope, status: 'submitted' }).select('student terms submittedAt createdAt').lean() : [],
  ]);

  return [
    ...slotChanges.map((r) => ({
      type: 'slot_change',
      id: idOf(r._id),
      student: idOf(r.student),
      createdAt: r.createdAt,
      summary: `${r.course && r.course.code ? `${r.course.code} ` : ''}${r.componentType}`,
      path: `/slot-change-requests/${r._id}`,
    })),
    ...extraHours.map((r) => ({
      type: 'extra_hours',
      id: idOf(r._id),
      student: idOf(r.student),
      createdAt: r.createdAt,
      summary: `${r.hours} extra hour${r.hours === 1 ? '' : 's'}, ${r.amount} ${r.currency || 'EGP'}`,
      path: `/extra-hours-requests/${r._id}`,
    })),
    ...removals.map((r) => ({
      type: 'mandatory_removal',
      id: idOf(r._id),
      student: idOf(r.student),
      createdAt: r.createdAt,
      summary: r.courseCode,
      path: `/mandatory-removals/${r._id}`,
    })),
    ...exitExams.map((r) => ({
      type: 'exit_exam',
      id: idOf(r._id),
      student: idOf(r.student),
      createdAt: r.createdAt,
      summary: r.courseCode,
      path: '/exit-exam-requests',
    })),
    ...plans.map((r) => ({
      type: 'graduation_plan',
      id: idOf(r._id),
      student: idOf(r.student),
      createdAt: r.submittedAt || r.createdAt,
      summary: `Submitted plan, ${(r.terms || []).length} term${(r.terms || []).length === 1 ? '' : 's'}`,
      path: `/graduation-plans/${r._id}`,
    })),
  ];
}

module.exports = { REQUEST_TYPES, TYPE_VALUES, loadPendingRequests };

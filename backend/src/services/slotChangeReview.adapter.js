const User = require('../models/User');
const Course = require('../models/Course');
const { HttpError } = require('../middleware/errorHandler');
const MAX_RESULTS = 200;

// ===================== M9 DEPENDENCY: finish these last =====================
// Field names of M9's SlotChangeRequest model. THESE ARE GUESSES: check them against the model.
const FIELDS = {
  student: 'student',          // ref to User
  course: 'course',            // ref to Course
  status: 'status',
  submittedAt: 'createdAt',
  currentSlot: 'currentSlot',
  requestedSlot: 'replacementSlot',
};

// The model is loaded lazily so the server still starts before M9 has merged.
function loadModel() {
  try {
    return require('../models/SlotChangeRequest');
  } catch {
    throw new HttpError(503, 'Slot-change requests are not available yet');
  }
}

// Get students currently assigned to this advisor.
// The student's current advisor is User.advisor (kept up to date by the advisor-assignment controller;
// AdvisorAssignment is only the history, and seeded students have no history record yet).
async function getAssignedStudentIds(advisorId) {
  const students = await User.find({ role: 'student', studentType: 'advising', advisor: advisorId })
    .select('_id')
    .lean();

  return students.map((s) => s._id);
}

// Map: student id (string) -> { id, fullName } of current advisor.
async function getAdvisorByStudent(studentIds) {
  const ids = (studentIds || []).filter(Boolean);

  if (!ids.length) return new Map();

  const students = await User.find({ _id: { $in: ids }, advisor: { $exists: true, $ne: null } })
    .select('advisor')
    .populate('advisor', 'fullName')
    .lean();

  const map = new Map();

  for (const student of students) {
    const advisor = student.advisor;

    if (advisor) {
      map.set(String(student._id), {
        id: advisor._id,
        fullName: advisor.fullName
      });
    }
  }

  return map;
}

// ============================================================================

async function getScope(user) {
  if (user.role === 'coordinator') return { all: true };
  return { all: false, studentIds: await getAssignedStudentIds(user._id) };
}

// >>> [44]
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// <<< [44]

async function buildMongoFilter(scope, filters) {
  const and = [];
  if (!scope.all) and.push({ [FIELDS.student]: { $in: scope.studentIds } });

  // >>> [44]
  if (filters.search) {
    const rx = new RegExp(escapeRegex(filters.search), 'i');
    const [students, courses] = await Promise.all([
      User.find({ role: 'student', $or: [{ fullName: rx }, { studentId: rx }] }).select('_id').lean(),
      Course.find({ code: rx }).select('_id').lean(),
    ]);
    and.push({
      $or: [
        { [FIELDS.student]: { $in: students.map((s) => s._id) } },
        { [FIELDS.course]: { $in: courses.map((c) => c._id) } },
      ],
    });
  }
  // <<< [44]

  // >>> [45]
  if (filters.status) and.push({ [FIELDS.status]: filters.status });
  if (filters.course) {
    const course = await Course.findOne({ code: filters.course }).select('_id').lean();
    and.push({ [FIELDS.course]: { $in: course ? [course._id] : [] } });
  }
  if (filters.advisor) {
    and.push({ [FIELDS.student]: { $in: await getAssignedStudentIds(filters.advisor) } });
  }
  if (filters.from || filters.to) {
    const range = {};
    if (filters.from) range.$gte = filters.from;
    if (filters.to) range.$lte = filters.to;
    and.push({ [FIELDS.submittedAt]: range });
  }
  // <<< [45]

  return and.length ? { $and: and } : {};
}

const statusLabel = (status) => (status ? status.charAt(0).toUpperCase() + status.slice(1) : status);

const slotView = (slot) =>
  slot
    ? {
        type: slot.type,
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
      }
    : null;

// >>> [45]
// Dropdown values for the filter bar: only advisors and courses that appear in the user's scope.
async function buildOptions(Model, scope) {
  const base = scope.all ? {} : { [FIELDS.student]: { $in: scope.studentIds } };
  const [courseIds, studentIds] = await Promise.all([
    Model.distinct(FIELDS.course, base),
    Model.distinct(FIELDS.student, base),
  ]);
  const courses = await Course.find({ _id: { $in: courseIds } }).select('code').sort('code').lean();
  const advisorByStudent = await getAdvisorByStudent(studentIds);
  const advisors = new Map();
  for (const advisor of advisorByStudent.values()) advisors.set(String(advisor.id), advisor);
  return {
    courses: courses.map((c) => ({ id: c._id, code: c.code })),
    advisors: [...advisors.values()],
  };
}
// <<< [45]

async function findRequests({ scope, filters = {} }) {
  const Model = loadModel();
  const mongoFilter = await buildMongoFilter(scope, filters);

  const docs = await Model.find(mongoFilter)
    .sort({ [FIELDS.submittedAt]: -1 })
    .limit(MAX_RESULTS)
    .populate(FIELDS.student, 'fullName studentId')
    .populate(FIELDS.course, 'code name')
    .lean();

  const advisorByStudent = await getAdvisorByStudent(docs.map((d) => d[FIELDS.student] && d[FIELDS.student]._id));

  const requests = docs.map((d) => {
    const student = d[FIELDS.student];
    const course = d[FIELDS.course];
    return {
      id: d._id,
      student: student ? { id: student._id, studentId: student.studentId, fullName: student.fullName } : null,
      course: course ? { id: course._id, code: course.code, name: course.name } : null,
      currentSlot: slotView(d[FIELDS.currentSlot]),
      requestedSlot: slotView(d[FIELDS.requestedSlot]),
      status: statusLabel(d[FIELDS.status]), // stored lowercase, shown as Pending / Approved / ...
      submittedAt: d[FIELDS.submittedAt],
      advisor: (student && advisorByStudent.get(String(student._id))) || null,
    };
  });

  const result = { requests, total: requests.length };
  // >>> [45]
  result.options = await buildOptions(Model, scope);
  // <<< [45]
  return result;
}

module.exports = { getScope, findRequests };
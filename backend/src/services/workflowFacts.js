const StudentSchedule = require('../models/StudentSchedule');
const { getWorkflowStatus, getBlockingStep, getLastUpdate } = require('./workflowStatus');

// One query for all listed students (not one per row). Returns Map<studentId string, facts>.
// A student with several terms' schedules uses their most recently updated one.
async function loadWorkflowFacts(studentIds) {
  const factsById = new Map();
  if (!studentIds.length) return factsById;

  const schedules = await StudentSchedule.find({ student: { $in: studentIds } })
    .select('student status updatedAt')
    .sort({ updatedAt: -1 })
    .lean();

  for (const sch of schedules) {
    const key = String(sch.student);
    if (!factsById.has(key)) {
      factsById.set(key, {
        schedule: { state: sch.status, updatedAt: sch.updatedAt },
        lastActionAt: sch.updatedAt,
      });
    }
  }
  return factsById;
}

// Same calculation for a single student (e.g. for the profile page).
async function getStudentWorkflow(student) {
  const factsById = await loadWorkflowFacts([student._id]);
  const facts = factsById.get(String(student._id)) || {};
  const workflowStatus = getWorkflowStatus(student, facts);
  return {
    workflowStatus,
    blockingStep: getBlockingStep(workflowStatus),
    lastUpdate: getLastUpdate(student, facts),
  };
}

module.exports = { loadWorkflowFacts, getStudentWorkflow };
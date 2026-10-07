const User = require('../models/User');
const { getWorkflowStatus, getBlockingStep } = require('../services/workflowStatus');

// GET / - list all students with workflow status and blocking step (req 6)
async function listStudents(req, res, next) {
  try {
    const students = await User.find({ role: 'student' })
      .select('fullName email studentId studentType major currentSemester academicStanding advisor isActive updatedAt')
      .populate('advisor', 'fullName email')
      .sort({ studentId: 1 })
      .lean();

    // TODO: pass real workflow facts once schedule/swap/extra-hours models are merged.
    const data = students.map((s) => {
      const workflowStatus = getWorkflowStatus(s);
      return {
        ...s,
        workflowStatus,
        blockingStep: getBlockingStep(workflowStatus),
        lastUpdate: s.updatedAt,
      };
    });

    res.json(data);
  } catch (err) {
    next(err);
  }
}

module.exports = { listStudents };
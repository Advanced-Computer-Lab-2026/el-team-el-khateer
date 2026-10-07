const User = require('../models/User');
const { getWorkflowStatus } = require('../services/workflowStatus');

// GET /students - list all students with their workflow status
async function listStudents(req, res, next) {
  try {
    const students = await User.find({ role: 'student' })
      .select('-__v')
      .sort({ studentId: 1 })
      .lean();

    const data = students.map((s) => ({
      ...s,
      workflowStatus: getWorkflowStatus(s),
    }));

    res.json(data);
  } catch (err) {
    next(err);
  }
}

module.exports = { listStudents };
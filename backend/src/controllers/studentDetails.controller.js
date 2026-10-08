const User = require('../models/User');
const {
  getWorkflowStatus,
  getBlockingStep,
} = require('../services/workflowStatus');

async function getStudentDetails(req, res, next) {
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

    const workflowStatus = getWorkflowStatus(student);

    res.json({
      ...student,
      workflowStatus,
      blockingStep: getBlockingStep(workflowStatus),
      lastUpdate: student.updatedAt,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getStudentDetails,
};
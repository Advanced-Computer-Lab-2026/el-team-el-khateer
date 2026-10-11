const User = require('../models/User');
const {
  getWorkflowStatus,
  getBlockingStep,
} = require('../services/workflowStatus');

async function getStudentDetails(req, res, next) {
  try {
    const { studentId } = req.params;

    // Advisors only open advising students; coordinators and administrators open any student
    const query = { studentId, role: 'student' };
    if (req.user.role === 'advisor') {
      query.studentType = 'advising';
    }

    const student = await User.findOne(query)
      .select(
        'fullName email studentId studentType faculty major currentSemester studyGroup gpa academicStanding probationCount consecutiveProbationSemesters advisor isActive updatedAt'
      )
      .populate('advisor', 'fullName email')
      .lean();

    if (!student) {
      return res.status(404).json({
        message: 'Student not found',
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
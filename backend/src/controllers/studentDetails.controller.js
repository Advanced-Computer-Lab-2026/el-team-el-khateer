const User = require('../models/User');
const mongoose = require('mongoose');
const { withWorkflow } = require('../services/workflowFacts');

async function getStudentDetails(req, res, next) {
  try {
    const { studentId } = req.params;

    // Advisors only open advising students; coordinators and administrators open any student
    // A student ID (64-10001) or a database id both work, so request lists can link straight to the student
    const query = { role: 'student' };
    if (mongoose.isValidObjectId(studentId)) query._id = studentId;
    else query.studentId = studentId;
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

    // Same calculation as the Students and Advising Students lists
    const [withStatus] = await withWorkflow([student]);

    res.json(withStatus);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getStudentDetails,
};
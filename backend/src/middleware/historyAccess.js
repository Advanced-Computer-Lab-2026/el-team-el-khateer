// Owner: M10 - Requirements 54, 55, 56 - Academic history / transcript access
const User = require('../models/User');
const { HttpError } = require('./errorHandler');

// Use AFTER protect on routes with a :studentId param (GUC ID, e.g. 64-12345).
// - Advising students may only open their own history/transcript.
// - Advisors and coordinators may open any advising student.
// Sets req.student (with advisor populated) for the controller.
async function historyAccess(req, res, next) {
  try {
    const { role, studentType, _id } = req.user;

    const student = await User.findOne({
      studentId: req.params.studentId,
      role: 'student',
    })
      .select('fullName email studentId major gpa currentSemester advisor studentType')
      .populate('advisor', 'fullName email');

    if (!student) throw new HttpError(404, 'Student not found');

    if (role === 'student') {
      if (studentType !== 'advising') {
        throw new HttpError(403, 'Only advising students can view academic history');
      }
      if (_id.toString() !== student._id.toString()) {
        throw new HttpError(403, 'You can only view your own academic history');
      }
    } else if (role === 'advisor' || role === 'coordinator') {
      if (student.studentType !== 'advising') {
        throw new HttpError(403, 'Academic history is only available for advising students');
      }
    } else {
      throw new HttpError(403, 'You are not allowed to do this');
    }

    req.student = student;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { historyAccess };

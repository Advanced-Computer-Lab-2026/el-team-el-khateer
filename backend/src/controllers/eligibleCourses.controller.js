// Owner: M6 - Requirement 70 - eligible courses of an advising student's draft term.
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { getEligibleCourses } = require('../services/eligibleCourses');

// GET /api/eligible-courses/:scheduleId   (req 70)
exports.getEligible = async (req, res, next) => {
  try {
    const { scheduleId } = req.params;
    if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
    const schedule = await AdvisingSchedule.findById(scheduleId).lean();
    if (!schedule) throw new HttpError(404, 'Schedule not found');

    const student = await User.findById(schedule.student).lean();
    if (!student || student.role !== 'student' || student.studentType !== 'advising') {
      throw new HttpError(404, 'Advising student not found');
    }

    const term = await Term.findById(schedule.term).lean();
    if (!term) throw new HttpError(404, 'Academic term not found');

    // Courses already on the draft are not offered again.
    const courses = await getEligibleCourses(student, term, {
      excludeCourseIds: (schedule.courses || []).map((c) => c.course),
    });

    res.json({
      term: { _id: term._id, season: term.season, academicYear: term.academicYear },
      courses,
    });
  } catch (err) {
    next(err);
  }
};

// Owner: M6 - Requirement 79 - validation issues of an advising student's draft schedule.
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { validateSchedule } = require('../services/scheduleValidator');

// GET /api/schedule-validation/:scheduleId   (req 79)
exports.getIssues = async (req, res, next) => {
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

    const result = await validateSchedule(schedule, student, term);
    res.json({ scheduleId: schedule._id, version: schedule.version, status: schedule.status, ...result });
  } catch (err) {
    next(err);
  }
};

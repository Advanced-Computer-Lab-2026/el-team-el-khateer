const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Offering = require('../models/Offering');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { HttpError } = require('../middleware/errorHandler');

// Owner: M7 | Requirement 75 - view the chosen courses' published slots and remaining capacity.
// GET /api/schedule-slots/:scheduleId
router.get('/:scheduleId', protect, authorize('advisor', 'coordinator', 'administrator'), async (req, res, next) => {
  try {
    const { scheduleId } = req.params;
    if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');

    const schedule = await AdvisingSchedule.findById(scheduleId)
      .populate('courses.course', 'code name creditHours')
      .lean();
    if (!schedule) throw new HttpError(404, 'Advising schedule not found');

    const offeringIds = (schedule.courses || []).map((course) => course.offering).filter(Boolean);
    const offerings = await Offering.find({
      _id: { $in: offeringIds },
      term: schedule.term,
      status: 'published',
    })
      .populate('course', 'code name')
      .lean();
    const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
    const selectedTypes = { lecture: 0, tutorial: 1, lab: 2 };

    const courses = (schedule.courses || []).map((scheduleCourse) => {
      const course = scheduleCourse.course || {};
      const offering = offeringById.get(String(scheduleCourse.offering));
      const selectedSlotIds = new Set((scheduleCourse.slots || []).map((slot) => String(slot.slotId)));
      const slots = (offering ? offering.slots || [] : [])
        .map((slot) => {
          const assignedCount = Number(slot.assignedCount || 0);
          const maxCapacity = Number(slot.maxCapacity || 0);
          return {
            slotId: String(slot._id),
            type: slot.type,
            groupNumber: slot.groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
            maxCapacity,
            assignedCount,
            remainingCapacity: Math.max(0, maxCapacity - assignedCount),
            selected: selectedSlotIds.has(String(slot._id)),
          };
        })
        .sort((a, b) => (selectedTypes[a.type] ?? 3) - (selectedTypes[b.type] ?? 3) || a.groupNumber - b.groupNumber);

      return {
        courseId: String(course._id || scheduleCourse.course),
        courseCode: course.code || 'Unknown course',
        courseName: course.name || '',
        creditHours: course.creditHours ?? null,
        offeringAvailable: Boolean(offering),
        slots,
      };
    });

    res.json({ scheduleId: String(schedule._id), termId: String(schedule.term), courses });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

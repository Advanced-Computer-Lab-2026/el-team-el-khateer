const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Offering = require('../models/Offering');
const { reserveSeat, releaseSeat } = require('../services/slotCapacity');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { HttpError } = require('../middleware/errorHandler');

function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

function snapshotSlot(slot) {
  return {
    slotId: slot._id,
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    location: slot.room,
  };
}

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

// Requirement 76 - assign one lecture/tutorial/lab choice per course without
// clashes, reserving every new seat through M7's atomic capacity service.
// PUT /api/schedule-slots/:scheduleId/courses/:courseId
router.put('/:scheduleId/courses/:courseId', protect, authorize('advisor', 'coordinator', 'administrator'), async (req, res, next) => {
  const reserved = [];
  let scheduleUpdated = false;
  try {
    const { scheduleId, courseId } = req.params;
    const { slotIds, version } = req.body || {};
    if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
    if (!mongoose.isValidObjectId(courseId)) throw new HttpError(400, 'Invalid course id');
    if (!Array.isArray(slotIds) || !Number.isInteger(version)) {
      throw new HttpError(400, 'slotIds and the current schedule version are required');
    }
    if (slotIds.some((id) => !mongoose.isValidObjectId(id))) {
      throw new HttpError(400, 'Every slot id must be a valid MongoDB ObjectId');
    }
    const requestedIds = slotIds.map(String);
    if (new Set(requestedIds).size !== requestedIds.length) {
      throw new HttpError(400, 'A slot can only be selected once');
    }

    const schedule = await AdvisingSchedule.findById(scheduleId).lean();
    if (!schedule) throw new HttpError(404, 'Advising schedule not found');
    if (schedule.status !== 'draft') throw new HttpError(409, `This schedule is ${schedule.status}; reopen it before editing`);
    if (schedule.version !== version) throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');

    const courseEntry = (schedule.courses || []).find((entry) => String(entry.course) === courseId);
    if (!courseEntry) throw new HttpError(404, 'This course is not in the draft');
    const offering = await Offering.findOne({
      _id: courseEntry.offering,
      course: courseEntry.course,
      term: schedule.term,
      status: 'published',
    }).lean();
    if (!offering) throw new HttpError(409, 'A published offering for this course is not available in the schedule term');

    const offeringSlots = offering.slots || [];
    const requestedSlots = requestedIds.map((id) => offeringSlots.find((slot) => String(slot._id) === id));
    if (requestedSlots.some((slot) => !slot)) {
      throw new HttpError(400, 'One or more selected slots do not belong to this course offering');
    }
    const types = new Set();
    for (const slot of requestedSlots) {
      if (types.has(slot.type)) throw new HttpError(400, `Choose only one ${slot.type} group`);
      types.add(slot.type);
    }

    const candidateSlots = requestedSlots.map(snapshotSlot);
    const otherScheduleSlots = (schedule.courses || [])
      .filter((entry) => String(entry.course) !== courseId)
      .flatMap((entry) => entry.slots || []);
    const allSelectedSlots = [...otherScheduleSlots, ...candidateSlots];
    for (let i = 0; i < allSelectedSlots.length; i += 1) {
      for (let j = i + 1; j < allSelectedSlots.length; j += 1) {
        if (slotsOverlap(allSelectedSlots[i], allSelectedSlots[j])) {
          throw new HttpError(409, `Schedule conflict: ${allSelectedSlots[i].type} and ${allSelectedSlots[j].type} overlap on ${allSelectedSlots[i].day}`);
        }
      }
    }

    const previousIds = new Set((courseEntry.slots || []).map((slot) => String(slot.slotId)));
    const nextIds = new Set(requestedIds);
    const added = requestedSlots.filter((slot) => !previousIds.has(String(slot._id)));
    const removed = (courseEntry.slots || []).filter((slot) => !nextIds.has(String(slot.slotId)));

    for (const slot of added) {
      const success = await reserveSeat(offering._id, slot._id);
      if (!success) throw new HttpError(409, `Group ${slot.groupNumber} (${slot.type}) is full or no longer available`);
      reserved.push({ offeringId: String(offering._id), slotId: String(slot._id) });
    }

    const updated = await AdvisingSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'draft', version, 'courses.course': courseEntry.course },
      { $set: { 'courses.$.slots': candidateSlots }, $inc: { version: 1 } },
      { new: true }
    ).populate('courses.course', 'code name creditHours type').lean();
    if (!updated) throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    scheduleUpdated = true;

    for (const slot of removed) await releaseSeat(offering._id, slot.slotId);
    res.json({ message: 'Course slots assigned to the draft', schedule: updated });
  } catch (err) {
    // The schedule write is version-guarded. If it loses a race or any new
    // reservation fails, undo only the seats reserved by this request.
    for (const reservation of scheduleUpdated ? [] : reserved) {
      try {
        await releaseSeat(reservation.offeringId, reservation.slotId);
      } catch (rollbackError) {
        console.error('Could not roll back a slot reservation', rollbackError);
      }
    }
    next(err);
  }
});

module.exports = router;

// Owner: M6 - Requirements 77, 78 - change or remove a student's assigned lecture, tutorial or lab slot.
// Seats go through M7's atomic capacity service (services/slotCapacity.js), so two users can never
// take the same final seat. Same flow as M7's assign endpoint (routes/scheduleSlots.routes.js).
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Offering = require('../models/Offering');
const { HttpError } = require('../middleware/errorHandler');
const { reserveSeat, releaseSeat } = require('../services/slotCapacity');

const COURSE_FIELDS = 'code name creditHours type';

function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

// Stored copy of an offering slot inside the schedule (same shape as M7's snapshotSlot).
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

const describe = (s) => `${s.type} group ${s.groupNumber} (${s.day} ${s.startTime}-${s.endTime})`;

// PATCH /api/slot-edit/:scheduleId/courses/:courseId   body: { fromSlotId, toSlotId, version }   (req 77)
exports.changeSlot = async (req, res, next) => {
  let reserved = null; // { offeringId, slotId } of the new seat, released again if the change fails
  let scheduleUpdated = false;
  try {
    const { scheduleId, courseId } = req.params;
    const { fromSlotId, toSlotId, version } = req.body || {};
    if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
    if (!mongoose.isValidObjectId(courseId)) throw new HttpError(400, 'Invalid course id');
    if (!mongoose.isValidObjectId(fromSlotId) || !mongoose.isValidObjectId(toSlotId)) {
      throw new HttpError(400, 'fromSlotId and toSlotId must be valid slot ids');
    }
    if (!Number.isInteger(version)) throw new HttpError(400, 'The current schedule version is required');
    if (String(fromSlotId) === String(toSlotId)) throw new HttpError(400, 'Choose a different group to change to');

    const schedule = await AdvisingSchedule.findById(scheduleId).lean();
    if (!schedule) throw new HttpError(404, 'Advising schedule not found');
    if (schedule.status !== 'draft') {
      throw new HttpError(409, `This schedule is ${schedule.status}; reopen it before editing`);
    }
    if (schedule.version !== version) {
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }

    const entry = (schedule.courses || []).find((c) => String(c.course) === String(courseId));
    if (!entry) throw new HttpError(404, 'This course is not in the draft');
    const current = (entry.slots || []).find((s) => String(s.slotId) === String(fromSlotId));
    if (!current) throw new HttpError(404, 'That slot is not assigned to this course');

    const offering = await Offering.findOne({
      _id: entry.offering,
      course: entry.course,
      term: schedule.term,
      status: 'published',
    }).lean();
    if (!offering) throw new HttpError(409, 'A published offering for this course is not available in the schedule term');

    const target = (offering.slots || []).find((s) => String(s._id) === String(toSlotId));
    if (!target) throw new HttpError(400, 'The new slot does not belong to this course offering');
    if (target.type !== current.type) {
      throw new HttpError(400, `A ${current.type} can only be changed to another ${current.type} group`);
    }

    // The new slot must not overlap any other slot of the student (the old one is being given up).
    const newSlot = snapshotSlot(target);
    const others = (schedule.courses || []).flatMap((c) =>
      (c.slots || [])
        .filter((s) => String(s.slotId) !== String(fromSlotId))
        .map((s) => ({ slot: s, course: c.course }))
    );
    const clash = others.find(({ slot }) => slotsOverlap(slot, newSlot));
    if (clash) {
      throw new HttpError(409, `Schedule conflict: ${describe(newSlot)} overlaps ${describe(clash.slot)}`);
    }

    // 1. Take the new seat atomically. Fails when the group is already full.
    const ok = await reserveSeat(offering._id, target._id);
    if (!ok) throw new HttpError(409, `Group ${target.groupNumber} (${target.type}) is full or no longer available`);
    reserved = { offeringId: offering._id, slotId: target._id };

    // 2. Save the change, guarded by the version so two edits cannot overwrite each other.
    const nextSlots = (entry.slots || []).map((s) => (String(s.slotId) === String(fromSlotId) ? newSlot : s));
    const updated = await AdvisingSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'draft', version, 'courses.course': entry.course },
      { $set: { 'courses.$.slots': nextSlots }, $inc: { version: 1 } },
      { new: true }
    )
      .populate('courses.course', COURSE_FIELDS)
      .lean();
    if (!updated) throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    scheduleUpdated = true;

    // 3. Only now give the old seat back.
    await releaseSeat(offering._id, current.slotId);

    res.json({
      message: `Changed ${current.type} from group ${current.groupNumber} to group ${target.groupNumber}`,
      schedule: updated,
    });
  } catch (err) {
    if (reserved && !scheduleUpdated) {
      try {
        await releaseSeat(reserved.offeringId, reserved.slotId);
      } catch (rollbackError) {
        console.error('Could not roll back a slot reservation', rollbackError);
      }
    }
    next(err);
  }
};

// DELETE /api/slot-edit/:scheduleId/courses/:courseId/slots/:slotId   body: { version }   (req 78)
// Removes one assigned slot and gives its seat back. The draft is saved first under the version guard,
// and only that winning request releases the seat, so the same seat can never be released twice.
exports.removeSlot = async (req, res, next) => {
  try {
    const { scheduleId, courseId, slotId } = req.params;
    const version = Number((req.body && req.body.version) ?? req.query.version);
    if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
    if (!mongoose.isValidObjectId(courseId)) throw new HttpError(400, 'Invalid course id');
    if (!mongoose.isValidObjectId(slotId)) throw new HttpError(400, 'Invalid slot id');
    if (!Number.isInteger(version)) throw new HttpError(400, 'The current schedule version is required');

    const schedule = await AdvisingSchedule.findById(scheduleId).lean();
    if (!schedule) throw new HttpError(404, 'Advising schedule not found');
    if (schedule.status !== 'draft') {
      throw new HttpError(409, `This schedule is ${schedule.status}; reopen it before editing`);
    }
    if (schedule.version !== version) {
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }

    const entry = (schedule.courses || []).find((c) => String(c.course) === String(courseId));
    if (!entry) throw new HttpError(404, 'This course is not in the draft');
    const current = (entry.slots || []).find((s) => String(s.slotId) === String(slotId));
    if (!current) throw new HttpError(404, 'That slot is not assigned to this course');

    // 1. Remove it from the draft. Only one request can win this version-guarded update.
    const nextSlots = (entry.slots || []).filter((s) => String(s.slotId) !== String(slotId));
    const updated = await AdvisingSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'draft', version, 'courses.course': entry.course },
      { $set: { 'courses.$.slots': nextSlots }, $inc: { version: 1 } },
      { new: true }
    )
      .populate('courses.course', COURSE_FIELDS)
      .lean();
    if (!updated) throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');

    // 2. Give the seat back (atomic, never below zero).
    if (entry.offering) {
      const released = await releaseSeat(entry.offering, current.slotId);
      if (!released) console.warn(`Seat for slot ${current.slotId} was already at zero when it was removed`);
    }

    res.json({
      message: `Removed ${current.type} group ${current.groupNumber}. Its seat is free again`,
      schedule: updated,
    });
  } catch (err) {
    next(err);
  }
};

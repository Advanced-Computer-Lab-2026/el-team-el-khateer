const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const StudentSchedule = require('../models/StudentSchedule');
const Offering = require('../models/Offering');
const { getScope } = require('../services/slotChangeReview.adapter');
const { reserveSeat, releaseSeat } = require('../services/slotCapacity');
const eventBus = require('../services/eventBus');
const { HttpError } = require('../middleware/errorHandler');

function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

function findCurrentOfferingSlot(offering, request) {
  const slots = offering.slots || [];
  const current = request.currentSlot;
  if (current.offeringSlotId) {
    return slots.find((slot) => String(slot._id) === String(current.offeringSlotId)) || null;
  }

  const sameTime = slots.filter(
    (slot) =>
      slot.type === current.type &&
      slot.day === current.day &&
      slot.startTime === current.startTime &&
      slot.endTime === current.endTime
  );
  const sameRoom = sameTime.filter((slot) => slot.room === current.location);
  if (sameRoom.length === 1) return sameRoom[0];
  if (sameRoom.length === 0 && sameTime.length === 1) return sameTime[0];
  return null;
}

function slotSnapshot(slot, scheduleSlotId) {
  return {
    slotId: scheduleSlotId || slot._id,
    offeringSlotId: slot._id,
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    location: slot.room,
  };
}

function isCurrentOfferingSlot(slot, request) {
  if (request.currentSlot.offeringSlotId) {
    return String(slot._id) === String(request.currentSlot.offeringSlotId);
  }

  const current = request.currentSlot;
  return (
    slot.type === current.type &&
    slot.day === current.day &&
    slot.startTime === current.startTime &&
    slot.endTime === current.endTime &&
    (!current.location || slot.room === current.location)
  );
}

async function getComparison(request) {
  const [schedule, offering] = await Promise.all([
    StudentSchedule.findById(request.schedule).populate('entries.course', 'code name').lean(),
    request.offering ? Offering.findById(request.offering).select('status slots').lean() : null,
  ]);

  if (!schedule) {
    return { available: false, message: 'The student schedule is no longer available.', alternatives: [] };
  }
  if (!offering) {
    return { available: false, message: 'The course offering is no longer available.', alternatives: [] };
  }

  const scheduledSlots = (schedule.entries || []).flatMap((entry) =>
    (entry.slots || [])
      .filter((slot) => String(slot._id) !== String(request.currentSlot.slotId))
      .map((slot) => ({ slot, course: entry.course }))
  );
  const alternatives = (offering.slots || [])
    .filter((slot) => slot.type === request.componentType && !isCurrentOfferingSlot(slot, request))
    .map((slot) => {
      const clashes = scheduledSlots
        .filter(({ slot: scheduled }) => slotsOverlap(slot, scheduled))
        .map(({ slot: scheduled, course }) => ({
          course: course ? { code: course.code, name: course.name } : null,
          slot: {
            type: scheduled.type,
            day: scheduled.day,
            startTime: scheduled.startTime,
            endTime: scheduled.endTime,
            location: scheduled.location || '',
          },
        }));
      const maxCapacity = Number(slot.maxCapacity) || 0;
      const assignedCount = Number(slot.assignedCount) || 0;
      const seatsLeft = Math.max(0, maxCapacity - assignedCount);

      return {
        id: String(slot._id),
        type: slot.type,
        groupNumber: slot.groupNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.room,
        seatsLeft,
        hasSeat: seatsLeft > 0,
        clashes,
        available: seatsLeft > 0 && clashes.length === 0,
      };
    });

  return {
    available: true,
    offeringPublished: offering.status === 'published',
    alternatives,
  };
}

// Owner: M7   |   Requirements: 46, 47, 48
// Do NOT edit app.js - this file is already mounted.
router.get('/:id', protect, authorize('advisor', 'coordinator'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid slot-change request id');
    }

    const scope = await getScope(req.user);
    const filter = { _id: req.params.id };
    if (!scope.all) filter.student = { $in: scope.studentIds };

    const request = await SlotChangeRequest.findOne(filter)
      .populate('student', 'fullName studentId email')
      .populate('course', 'code name')
      .populate('term', 'season academicYear')
      .populate('respondedBy', 'fullName role')
      .lean();

    if (!request) throw new HttpError(404, 'Slot-change request not found');
    const comparison = request.status === 'pending' ? await getComparison(request) : null;

    res.json({
      request: {
        id: request._id,
        student: request.student
          ? {
              id: request.student._id,
              fullName: request.student.fullName,
              studentId: request.student.studentId,
              email: request.student.email,
            }
          : null,
        course: request.course
          ? { id: request.course._id, code: request.course.code, name: request.course.name }
          : null,
        term: request.term ? `${request.term.season} ${request.term.academicYear}` : null,
        componentType: request.componentType,
        currentSlot: request.currentSlot || null,
        replacementSlot: request.replacementSlot || null,
        preferenceNote: request.preferenceNote || '',
        status: SlotChangeRequest.STATUS_LABELS[request.status] || request.status,
        responseNote: request.responseNote || '',
        respondedBy: request.respondedBy
          ? { fullName: request.respondedBy.fullName, role: request.respondedBy.role }
          : null,
        respondedAt: request.respondedAt || null,
        submittedAt: request.createdAt,
        withdrawnAt: request.withdrawnAt || null,
        comparison,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /:id/decision body: { decision: 'approved'|'rejected', replacementSlotId?, note? }
router.patch('/:id/decision', protect, authorize('advisor', 'coordinator'), async (req, res, next) => {
  let session;
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid slot-change request id');
    }

    const body = req.body || {};
    const decision = typeof body.decision === 'string' ? body.decision.trim().toLowerCase() : '';
    if (!['approved', 'rejected'].includes(decision)) {
      throw new HttpError(400, 'Decision must be approved or rejected');
    }
    if (body.note !== undefined && body.note !== null && typeof body.note !== 'string') {
      throw new HttpError(400, 'The response note must be text');
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > 500) throw new HttpError(400, 'The response note must be at most 500 characters');
    if (decision === 'rejected' && !note) {
      throw new HttpError(400, 'A response note is required when rejecting a request');
    }
    if (decision === 'approved' && !mongoose.isValidObjectId(body.replacementSlotId)) {
      throw new HttpError(400, 'Choose the exact replacement slot');
    }

    const scope = await getScope(req.user);
    const requestFilter = { _id: req.params.id };
    if (!scope.all) requestFilter.student = { $in: scope.studentIds };

    let result;
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const request = await SlotChangeRequest.findOne(requestFilter).session(session);
      if (!request) throw new HttpError(404, 'Slot-change request not found');
      if (request.status !== 'pending') {
        throw new HttpError(409, 'Only a pending slot-change request can be decided');
      }

      let replacement = null;
      if (decision === 'approved') {
        if (!request.offering) {
          throw new HttpError(409, 'The course offering for this request is no longer available');
        }

        const schedule = await StudentSchedule.findOne({
          _id: request.schedule,
          student: request.student,
          studentType: 'advising',
          status: 'ready_for_review',
        }).session(session);
        if (!schedule) {
          throw new HttpError(409, 'The student schedule is no longer Ready for Student Review');
        }
        const offering = await Offering.findOne({
          _id: request.offering,
          course: request.course,
          term: request.term,
          status: 'published',
        }).session(session);
        if (!offering) {
          throw new HttpError(409, 'A published offering for this request is no longer available');
        }

        const courseEntry = schedule.entries.find(
          (entry) => String(entry.course) === String(request.course)
        );
        const currentScheduleSlot = courseEntry && courseEntry.slots.id(request.currentSlot.slotId);
        if (!currentScheduleSlot) {
          throw new HttpError(409, 'The slot being changed is no longer in the student schedule');
        }
        if (
          currentScheduleSlot.type !== request.currentSlot.type ||
          currentScheduleSlot.day !== request.currentSlot.day ||
          currentScheduleSlot.startTime !== request.currentSlot.startTime ||
          currentScheduleSlot.endTime !== request.currentSlot.endTime ||
          (request.currentSlot.location && currentScheduleSlot.location !== request.currentSlot.location)
        ) {
          throw new HttpError(409, 'The student schedule changed after this request was submitted');
        }

        const target = offering.slots.id(body.replacementSlotId);
        if (!target || target.type !== request.componentType) {
          throw new HttpError(400, 'Choose a replacement slot of the requested component type');
        }
        const currentOfferingSlot = findCurrentOfferingSlot(offering, request);
        if (!currentOfferingSlot) {
          throw new HttpError(409, 'The current offering slot could not be identified');
        }
        if (String(target._id) === String(currentOfferingSlot._id)) {
          throw new HttpError(400, 'Choose a different slot from the current one');
        }

        const conflict = schedule.entries
          .flatMap((entry) => entry.slots.map((slot) => ({ slot, course: entry.course })))
          .find(
            ({ slot }) =>
              String(slot._id) !== String(currentScheduleSlot._id) && slotsOverlap(slot, target)
          );
        if (conflict) {
          throw new HttpError(
            409,
            `Schedule conflict: ${target.type} group ${target.groupNumber} (${target.day} ${target.startTime}-${target.endTime}) overlaps another scheduled slot`
          );
        }

        const reserved = await reserveSeat(offering._id, target._id, { session });
        if (!reserved) {
          throw new HttpError(409, `Group ${target.groupNumber} (${target.type}) is full or no longer available`);
        }
        const released = await releaseSeat(offering._id, currentOfferingSlot._id, { session });
        if (!released) {
          throw new HttpError(409, 'The current slot capacity could not be released; no changes were made');
        }

        currentScheduleSlot.type = target.type;
        currentScheduleSlot.day = target.day;
        currentScheduleSlot.startTime = target.startTime;
        currentScheduleSlot.endTime = target.endTime;
        currentScheduleSlot.location = target.room;
        await schedule.save({ session });

        replacement = slotSnapshot(target, currentScheduleSlot._id);
        request.replacementSlot = replacement;
      }

      const decidedAt = new Date();
      request.status = decision;
      request.responseNote = note;
      request.respondedBy = req.user._id;
      request.respondedAt = decidedAt;
      await request.save({ session });

      result = {
        requestId: String(request._id),
        studentId: String(request.student),
        decision,
        response: {
          id: String(request._id),
          status: SlotChangeRequest.STATUS_LABELS[request.status] || request.status,
          replacementSlot: replacement,
          responseNote: request.responseNote,
          respondedAt: request.respondedAt,
          respondedBy: { fullName: req.user.fullName, role: req.user.role },
        },
      };
    });

    eventBus.emit('slotchange.decided', {
      requestId: result.requestId,
      studentId: result.studentId,
      decision: result.decision,
    });

    res.json({
      message: `Slot-change request ${result.decision}`,
      request: result.response,
    });
  } catch (err) {
    next(err);
  } finally {
    if (session) await session.endSession();
  }
});

module.exports = router;

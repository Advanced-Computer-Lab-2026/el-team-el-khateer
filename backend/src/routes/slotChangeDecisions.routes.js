const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const StudentSchedule = require('../models/StudentSchedule');
const Offering = require('../models/Offering');
const { getScope } = require('../services/slotChangeReview.adapter');
const { HttpError } = require('../middleware/errorHandler');

function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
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

// Owner: M7   |   Requirements: 46, 47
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

module.exports = router;

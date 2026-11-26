// Owner: M7 | Requirements 46, 47, 48 - details, comparison and decision of a slot-change request.
// The request is filed against the student's Advising Schedule (Ready for Student Review) and the decision
// changes that schedule. Seats go through services/slotCapacity.js (atomic reserve / release).
const mongoose = require('mongoose');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Offering = require('../models/Offering');
const { getScope } = require('../services/slotChangeReview.adapter');
const { reserveSeat, releaseSeat } = require('../services/slotCapacity');
const eventBus = require('../services/eventBus');
const { HttpError } = require('../middleware/errorHandler');

const NOTE_MAX = 500;

function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

// Stored copy of an offering slot (same shape as AdvisingSchedule slots and SlotChangeRequest snapshots).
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

// ---------- Req 47: current slot vs alternatives, seats left, timetable clashes ----------
async function getComparison(request) {
  const [schedule, offering] = await Promise.all([
    AdvisingSchedule.findById(request.schedule).populate('courses.course', 'code name').lean(),
    Offering.findById(request.offering).select('status slots').lean(),
  ]);

  if (!schedule) {
    return { available: false, message: 'The student schedule is no longer available.', alternatives: [] };
  }
  if (schedule.status !== 'ready_for_review') {
    return {
      available: false,
      message: 'The student schedule is no longer Ready for Student Review, so this request cannot be decided.',
      alternatives: [],
    };
  }
  if (!offering) {
    return { available: false, message: 'The course offering is no longer available.', alternatives: [] };
  }

  const currentSlotId = String(request.currentSlot.slotId);
  const scheduledSlots = (schedule.courses || []).flatMap((entry) =>
    (entry.slots || [])
      .filter((slot) => String(slot.slotId) !== currentSlotId)
      .map((slot) => ({ slot, course: entry.course }))
  );

  const seatsOf = (slot) => Math.max(0, (Number(slot.maxCapacity) || 0) - (Number(slot.assignedCount) || 0));
  const viewOf = (slot) => ({
    id: String(slot._id),
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    location: slot.room,
  });

  const current = (offering.slots || []).find((slot) => String(slot._id) === currentSlotId);

  const alternatives = (offering.slots || [])
    .filter((slot) => slot.type === request.componentType && String(slot._id) !== currentSlotId)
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
      const seatsLeft = seatsOf(slot);

      return {
        ...viewOf(slot),
        seatsLeft,
        hasSeat: seatsLeft > 0,
        clashes,
        available: seatsLeft > 0 && clashes.length === 0,
      };
    })
    .sort((a, b) => (a.groupNumber || 0) - (b.groupNumber || 0));

  return {
    available: true,
    offeringPublished: offering.status === 'published',
    current: current ? { ...viewOf(current), seatsLeft: seatsOf(current) } : null,
    alternatives,
  };
}

// GET /api/slot-change-decisions/:id   (req 46 details + req 47 comparison)
exports.getDetails = async (req, res, next) => {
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
};

// Puts a claimed request back to Pending when a later step of the approval failed.
async function revertClaim(requestId) {
  try {
    await SlotChangeRequest.updateOne(
      { _id: requestId, status: 'approved' },
      {
        $set: { status: 'pending', responseNote: '' },
        $unset: { replacementSlot: 1, respondedBy: 1, respondedAt: 1 },
      }
    );
  } catch (err) {
    console.error('[slotChangeDecisions] could not put the request back to Pending:', err);
  }
}

// PATCH /api/slot-change-decisions/:id/decision   body: { decision: 'approved'|'rejected', replacementSlotId?, note? }
// The note is optional for both decisions (req 48). Approval needs the exact replacement slot.
//
// Approval is made safe without a multi-document transaction (works on a standalone MongoDB too), step by step:
//   1. claim the request (Pending -> Approved in ONE conditional update, so it can only be decided once),
//   2. take the new seat (reserveSeat: the capacity check is part of the update, so the last seat goes to one request only),
//   3. update the schedule (conditional on status Ready for Student Review and the schedule version),
//   4. give the old seat back.
// If step 2 or 3 fails, the earlier steps are undone and the request is Pending again.
exports.decide = async (req, res, next) => {
  let reservedSeat = null; // { offeringId, slotId } of the new seat while the approval is in progress
  let claimedId = null;
  let scheduleUpdated = false;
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
    if (note.length > NOTE_MAX) throw new HttpError(400, `The response note must be at most ${NOTE_MAX} characters`);
    if (decision === 'approved' && !mongoose.isValidObjectId(body.replacementSlotId)) {
      throw new HttpError(400, 'Choose the exact replacement slot');
    }

    const scope = await getScope(req.user);
    const requestFilter = { _id: req.params.id };
    if (!scope.all) requestFilter.student = { $in: scope.studentIds };

    const request = await SlotChangeRequest.findOne(requestFilter).lean();
    if (!request) throw new HttpError(404, 'Slot-change request not found');
    if (request.status !== 'pending') {
      throw new HttpError(409, 'Only a pending slot-change request can be decided');
    }

    const respondedAt = new Date();
    const answer = { responseNote: note, respondedBy: req.user._id, respondedAt };
    let replacement = null;

    if (decision === 'rejected') {
      const rejected = await SlotChangeRequest.findOneAndUpdate(
        { _id: request._id, status: 'pending' },
        { $set: { status: 'rejected', ...answer } },
        { new: true }
      ).lean();
      if (!rejected) throw new HttpError(409, 'Only a pending slot-change request can be decided');
    } else {
      // ---- validate everything against the live data ----
      const schedule = await AdvisingSchedule.findOne({
        _id: request.schedule,
        student: request.student,
        status: 'ready_for_review',
      }).lean();
      if (!schedule) throw new HttpError(409, 'The student schedule is no longer Ready for Student Review');

      const entry = (schedule.courses || []).find((c) => String(c.course) === String(request.course));
      const current = entry && (entry.slots || []).find((s) => String(s.slotId) === String(request.currentSlot.slotId));
      if (!entry || !current) {
        throw new HttpError(409, 'The slot being changed is no longer in the student schedule');
      }

      const offering = await Offering.findOne({
        _id: entry.offering,
        course: request.course,
        term: schedule.term,
        status: 'published',
      }).lean();
      if (!offering) throw new HttpError(409, 'A published offering for this request is no longer available');

      const target = (offering.slots || []).find((s) => String(s._id) === String(body.replacementSlotId));
      if (!target || target.type !== request.componentType) {
        throw new HttpError(400, 'Choose a replacement slot of the requested component type');
      }
      if (String(target._id) === String(current.slotId)) {
        throw new HttpError(400, 'Choose a different slot from the current one');
      }

      // The new slot must not overlap any other slot of the student (the old one is being given up).
      const newSlot = snapshotSlot(target);
      const clash = (schedule.courses || [])
        .flatMap((c) => c.slots || [])
        .find((s) => String(s.slotId) !== String(current.slotId) && slotsOverlap(s, newSlot));
      if (clash) {
        throw new HttpError(409, `Schedule conflict: ${describe(newSlot)} overlaps ${describe(clash)}`);
      }

      // ---- 1. claim the request ----
      replacement = newSlot;
      const claimed = await SlotChangeRequest.findOneAndUpdate(
        { _id: request._id, status: 'pending' },
        { $set: { status: 'approved', replacementSlot: replacement, ...answer } },
        { new: true }
      ).lean();
      if (!claimed) throw new HttpError(409, 'Only a pending slot-change request can be decided');
      claimedId = claimed._id;

      // ---- 2. take the new seat (atomic; fails when the group is full) ----
      const reserved = await reserveSeat(offering._id, target._id);
      if (!reserved) {
        throw new HttpError(409, `Group ${target.groupNumber} (${target.type}) is full or no longer available`);
      }
      reservedSeat = { offeringId: offering._id, slotId: target._id };

      // ---- 3. save the schedule, guarded by status and version ----
      const nextSlots = (entry.slots || []).map((s) => (String(s.slotId) === String(current.slotId) ? newSlot : s));
      const updated = await AdvisingSchedule.findOneAndUpdate(
        {
          _id: schedule._id,
          status: 'ready_for_review',
          version: schedule.version,
          'courses.course': entry.course,
        },
        { $set: { 'courses.$.slots': nextSlots }, $inc: { version: 1 } },
        { new: true }
      ).lean();
      if (!updated) {
        throw new HttpError(409, 'The student schedule changed while you were deciding. Reload and try again');
      }
      scheduleUpdated = true;

      // ---- 4. only now give the old seat back ----
      const released = await releaseSeat(offering._id, current.slotId);
      if (!released) console.warn(`Seat for slot ${current.slotId} was already at zero when it was released`);
    }

    eventBus.emit('slotchange.decided', {
      requestId: String(request._id),
      studentId: String(request.student),
      decision,
    });

    res.json({
      message: `Slot-change request ${decision}`,
      request: {
        id: String(request._id),
        status: SlotChangeRequest.STATUS_LABELS[decision],
        replacementSlot: replacement,
        responseNote: note,
        respondedAt,
        respondedBy: { fullName: req.user.fullName, role: req.user.role },
      },
    });
  } catch (err) {
    if (!scheduleUpdated) {
      if (reservedSeat) {
        try {
          await releaseSeat(reservedSeat.offeringId, reservedSeat.slotId);
        } catch (rollbackError) {
          console.error('Could not roll back a slot reservation', rollbackError);
        }
      }
      if (claimedId) await revertClaim(claimedId);
    }
    next(err);
  }
};

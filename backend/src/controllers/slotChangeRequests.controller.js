// Owner: M9 | Requirement 40: an advising student asks to change ONE lecture / tutorial / lab slot
// of their completed schedule. (Reqs 41 and 42 - view my requests, withdraw - are added to this file later.)
const mongoose = require('mongoose');
const StudentSchedule = require('../models/StudentSchedule');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const Term = require('../models/Term');
const Offering = require('../models/Offering');
const eventBus = require('../services/eventBus');
const { isDeadlinePassed, assertBeforeDeadline } = require('../services/termDeadlines');
const { HttpError } = require('../middleware/errorHandler');

const NOTE_MAX = 500;

// StudentSchedule.term is a plain string such as 'Winter 2026-2027' (or 'Winter 2026').
// Term documents are keyed by season + academicYear, so we look the Term up from that string.
async function findTermByName(termName) {
  const match = /^\s*(\w+)\s+(\d{4})(?:\s*-\s*(\d{4}))?\s*$/.exec(String(termName || ''));
  if (!match) return null;
  const [, season, fromYear, toYear] = match;
  const academicYear = toYear
    ? `${fromYear}-${toYear}`
    : { $regex: `^${fromYear}-` }; // 'Winter 2026' -> any academic year starting in 2026
  return Term.findOne({ season, academicYear }).lean();
}

// A StudentSchedule slot has no group number, but the course Offering does. Find the offering slot that matches
// (same type, day and times, and the same room). If the room differs, accept a match only when it is unique.
function matchOfferingSlot(offering, slot) {
  if (!offering) return null;
  const sameTime = (offering.slots || []).filter(
    (o) => o.type === slot.type && o.day === slot.day && o.startTime === slot.startTime && o.endTime === slot.endTime
  );
  const sameRoom = sameTime.filter((o) => o.room === slot.location);
  if (sameRoom.length === 1) return sameRoom[0];
  if (sameRoom.length === 0 && sameTime.length === 1) return sameTime[0];
  return null;
}

// The student's schedule that is currently Ready for Student Review (there is at most one per term).
function findReadySchedule(studentId) {
  return StudentSchedule.findOne({ student: studentId, studentType: 'advising', status: 'ready_for_review' })
    .sort({ createdAt: -1 })
    .populate('entries.course', 'code name')
    .lean();
}

// ---------- Req 40 (screen data): the slots the student can ask to change ----------
// GET /api/slot-change-requests/eligible
// Always answers 200. `available: false` + `reason` explains why the student cannot request right now.
async function getEligibleSlots(req, res, next) {
  try {
    const schedule = await findReadySchedule(req.user._id);
    if (!schedule) {
      return res.json({
        available: false,
        reason: 'Slot-change requests are only possible while your schedule is Ready for Student Review.',
      });
    }

    const term = await findTermByName(schedule.term);
    if (!term) throw new HttpError(404, `Academic term "${schedule.term}" not found`);
    const termName = `${term.season} ${term.academicYear}`;
    if (isDeadlinePassed(term, 'advising')) {
      return res.json({
        available: false,
        reason: `The advising deadline for ${termName} has passed, so slot-change requests are closed.`,
      });
    }

    // Slots that already have a Pending request cannot be requested again.
    const pending = await SlotChangeRequest.find({
      student: req.user._id,
      schedule: schedule._id,
      status: 'pending',
    })
      .select('currentSlot.slotId')
      .lean();
    const pendingSlotIds = new Set(pending.map((p) => String(p.currentSlot.slotId)));

    // The offerings of these courses in this term, to show each slot's group number.
    const courseIds = (schedule.entries || []).map((e) => (e.course && e.course._id) || e.course);
    const offerings = await Offering.find({ course: { $in: courseIds }, term: term._id })
      .select('course slots')
      .lean();
    const offeringByCourse = new Map(offerings.map((o) => [String(o.course), o]));

    const courses = (schedule.entries || []).map((entry) => {
      const courseId = String((entry.course && entry.course._id) || entry.course);
      const offering = offeringByCourse.get(courseId);
      return {
        courseId,
        code: (entry.course && entry.course.code) || '',
        name: (entry.course && entry.course.name) || '',
        slots: (entry.slots || []).map((s) => {
          const match = matchOfferingSlot(offering, s);
          return {
            slotId: String(s._id),
            type: s.type,
            groupNumber: match ? match.groupNumber : undefined,
            day: s.day,
            startTime: s.startTime,
            endTime: s.endTime,
            location: s.location,
            pending: pendingSlotIds.has(String(s._id)),
          };
        }),
      };
    });

    res.json({
      available: true,
      term: termName,
      advisingDeadline: term.advisingDeadline,
      scheduleId: String(schedule._id),
      courses,
    });
  } catch (err) {
    next(err);
  }
}

// ---------- Req 40: submit a request ----------
// POST /api/slot-change-requests   body: { courseId, slotId, preferenceNote? }
// The student only ASKS: nothing in the schedule changes here (an advisor or the coordinator decides).
async function createSlotChangeRequest(req, res, next) {
  try {
    const { courseId, slotId, preferenceNote } = req.body || {};
    if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(slotId)) {
      throw new HttpError(400, 'Choose the course slot you want to change');
    }
    if (preferenceNote !== undefined && preferenceNote !== null && typeof preferenceNote !== 'string') {
      throw new HttpError(400, 'The preference note must be text');
    }
    const note = (preferenceNote || '').trim();
    if (note.length > NOTE_MAX) throw new HttpError(400, `The preference note can be at most ${NOTE_MAX} characters`);

    // Only while the completed schedule is Ready for Student Review ...
    const schedule = await StudentSchedule.findOne({
      student: req.user._id,
      studentType: 'advising',
      status: 'ready_for_review',
    })
      .sort({ createdAt: -1 })
      .lean();
    if (!schedule) {
      throw new HttpError(409, 'You can only request a slot change while your schedule is Ready for Student Review');
    }

    // ... and before the advising deadline (throws 403 once it has passed).
    const term = await findTermByName(schedule.term);
    if (!term) throw new HttpError(404, `Academic term "${schedule.term}" not found`);
    await assertBeforeDeadline(term._id, 'advising');

    // The course and slot must really be in THIS student's schedule.
    const entry = (schedule.entries || []).find((e) => String(e.course) === String(courseId));
    if (!entry) throw new HttpError(404, 'That course is not in your schedule');
    const slot = (entry.slots || []).find((s) => String(s._id) === String(slotId));
    if (!slot) throw new HttpError(404, 'That slot is not in your schedule');

    // Look up the offering to copy the group number (and to link the offering for M7). Both are optional.
    const offering = await Offering.findOne({ course: entry.course, term: term._id }).select('slots').lean();
    const offeringSlot = matchOfferingSlot(offering, slot);

    let request;
    try {
      request = await SlotChangeRequest.create({
        student: req.user._id,
        schedule: schedule._id,
        term: term._id,
        course: entry.course,
        offering: offering ? offering._id : undefined,
        componentType: slot.type,
        currentSlot: {
          slotId: slot._id,
          offeringSlotId: offeringSlot ? offeringSlot._id : undefined,
          type: slot.type,
          groupNumber: offeringSlot ? offeringSlot.groupNumber : undefined,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          location: slot.location,
        },
        preferenceNote: note,
      });
    } catch (err) {
      // The unique index allows only one Pending request per slot.
      if (err.code === 11000) throw new HttpError(409, 'You already have a pending request for this slot');
      throw err;
    }

    // Tell the advisor (listeners are M2's; see docs/EVENTS.md). Never blocks or fails the request.
    let advisorId = null;
    try {
      const assignment = await AdvisorAssignment.findOne({ student: req.user._id, endedAt: null })
        .select('advisor')
        .lean();
      if (assignment) advisorId = String(assignment.advisor);
    } catch (err) {
      console.error('[slotChangeRequests] could not look up the advisor:', err);
    }
    eventBus.emit('slotchange.submitted', {
      requestId: String(request._id),
      studentId: String(req.user._id),
      advisorId,
    });

    res.status(201).json(request);
  } catch (err) {
    next(err);
  }
}

module.exports = { getEligibleSlots, createSlotChangeRequest };

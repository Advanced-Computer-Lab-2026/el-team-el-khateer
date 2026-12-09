// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// Advisor side: publish office-hour slots, list my slots, cancel a slot.
const AdvisingSlot = require('../models/AdvisingSlot');
const { MODES } = require('../models/AdvisingSlot');
const { HttpError } = require('../middleware/errorHandler');
const { notifyCancelledForStudent, notifySummaryShared } = require('../services/officeHours');

const MINUTE = 60 * 1000;
const MIN_SLOT_MINUTES = 10;
const MAX_SLOT_MINUTES = 120;
const MAX_BLOCK_HOURS = 8; // one block = one sitting, e.g. Tue 10:00-12:00
const MAX_REPEAT_WEEKS = 12;
const MAX_SLOTS_PER_REQUEST = 60;
const TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo'; // same setting as M2's and M6's code

// A removed advisor (Req 12) keeps the account, but must not publish new office hours.
function ensureInAdvisingSystem(user) {
  if (user.isInAdvisingSystem === false) {
    throw new HttpError(403, 'You are not in the advising system, so you cannot publish office hours');
  }
}

function parseDate(value, label) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new HttpError(400, `${label} is missing or not a valid date`);
  }
  return date;
}

// "Tue 10:00-11:00 in 20-minute slots, for 3 weeks" -> 9 x { startsAt, endsAt }, in time order.
function buildSlotTimes(blockStart, blockEnd, slotMinutes, repeatWeeks) {
  const times = [];
  const length = slotMinutes * MINUTE;
  for (let week = 0; week < repeatWeeks; week += 1) {
    const weekStart = new Date(blockStart);
    weekStart.setDate(weekStart.getDate() + 7 * week);
    const weekEnd = new Date(blockEnd);
    weekEnd.setDate(weekEnd.getDate() + 7 * week);

    for (let start = weekStart.getTime(); start + length <= weekEnd.getTime(); start += length) {
      times.push({ startsAt: new Date(start), endsAt: new Date(start + length) });
    }
  }
  return times;
}

// Two time ranges overlap when each one starts before the other one ends.
const overlaps = (a, b) => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

const timeLabel = (date) =>
  date.toLocaleString('en-GB', {
    timeZone: TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

// POST /api/advisors/office-hours/slots
// body: { startsAt, endsAt, slotMinutes, repeatWeeks?, mode?, location }
async function createSlots(req, res, next) {
  try {
    ensureInAdvisingSystem(req.user);

    const { startsAt, endsAt, slotMinutes, repeatWeeks = 1, mode = 'in_person', location } = req.body;
    const blockStart = parseDate(startsAt, 'Start time');
    const blockEnd = parseDate(endsAt, 'End time');
    const minutes = Number(slotMinutes);
    const weeks = Number(repeatWeeks);
    const place = typeof location === 'string' ? location.trim() : '';

    if (!Number.isInteger(minutes) || minutes < MIN_SLOT_MINUTES || minutes > MAX_SLOT_MINUTES) {
      throw new HttpError(400, `Slot length must be a whole number between ${MIN_SLOT_MINUTES} and ${MAX_SLOT_MINUTES} minutes`);
    }
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_REPEAT_WEEKS) {
      throw new HttpError(400, `Repeat must be between 1 and ${MAX_REPEAT_WEEKS} weeks`);
    }
    if (!MODES.includes(mode)) throw new HttpError(400, 'Mode must be in_person or online');
    if (!place) throw new HttpError(400, 'Room or meeting link is required');
    if (blockEnd <= blockStart) throw new HttpError(400, 'End time must be after start time');
    if (blockStart <= new Date()) throw new HttpError(400, 'Office hours must start in the future');
    if (blockEnd - blockStart > MAX_BLOCK_HOURS * 60 * MINUTE) {
      throw new HttpError(400, `One block of office hours can be at most ${MAX_BLOCK_HOURS} hours`);
    }

    const times = buildSlotTimes(blockStart, blockEnd, minutes, weeks);
    if (times.length === 0) throw new HttpError(400, `The block is shorter than one ${minutes}-minute slot`);
    if (times.length > MAX_SLOTS_PER_REQUEST) {
      throw new HttpError(400, `That would create ${times.length} slots; the maximum is ${MAX_SLOTS_PER_REQUEST} at once`);
    }

    // No overlap with this advisor's existing slots (cancelled ones don't count).
    const existing = await AdvisingSlot.find({
      advisor: req.user._id,
      status: { $ne: 'cancelled' },
      startsAt: { $lt: times[times.length - 1].endsAt },
      endsAt: { $gt: times[0].startsAt },
    })
      .select('startsAt endsAt')
      .lean();

    const clashes = times.filter((t) => existing.some((e) => overlaps(t, e)));
    if (clashes.length > 0) {
      const shown = clashes.slice(0, 3).map((c) => timeLabel(c.startsAt)).join('; ');
      const more = clashes.length > 3 ? ` and ${clashes.length - 3} more` : '';
      throw new HttpError(409, `These times overlap office hours you already published: ${shown}${more}`);
    }

    const slots = await AdvisingSlot.insertMany(
      times.map((t) => ({ advisor: req.user._id, startsAt: t.startsAt, endsAt: t.endsAt, mode, location: place }))
    );

    res.status(201).json({
      message: `${slots.length} office-hour slot(s) published`,
      count: slots.length,
      slots,
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/advisors/office-hours/slots/mine?range=upcoming|past|all   (default: upcoming)
async function listMySlots(req, res, next) {
  try {
    const range = req.query.range || 'upcoming';
    const now = new Date();
    const filter = { advisor: req.user._id };

    if (range === 'upcoming') filter.endsAt = { $gte: now };
    else if (range === 'past') filter.endsAt = { $lt: now };
    else if (range !== 'all') throw new HttpError(400, 'range must be upcoming, past or all');

    const slots = await AdvisingSlot.find(filter)
      .sort({ startsAt: range === 'past' ? -1 : 1 })
      .populate('student', 'fullName studentId email')
      .lean();

    res.json({ slots });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/advisors/office-hours/slots/:id/cancel   body: { reason }  (reason required if booked)
async function cancelSlot(req, res, next) {
  try {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';

    const slot = await AdvisingSlot.findOne({ _id: req.params.id, advisor: req.user._id });
    if (!slot) throw new HttpError(404, 'Office-hour slot not found');
    if (!['open', 'booked'].includes(slot.status)) {
      throw new HttpError(409, `This slot is already ${slot.status.replace('_', ' ')}`);
    }
    if (slot.startsAt <= new Date()) {
      throw new HttpError(409, 'This slot has already started, so it can no longer be cancelled');
    }
    if (slot.status === 'booked' && !reason) {
      throw new HttpError(400, 'Please give a reason. The student will see it.');
    }

    const changes = { status: 'cancelled', cancelledBy: req.user._id, cancelledAt: new Date() };
    if (reason) changes.cancelReason = reason;

    // Atomic: only cancels if the slot is still exactly as we read it
    // (e.g. a student did not book it in the last moment).
    const updated = await AdvisingSlot.findOneAndUpdate(
      { _id: slot._id, status: slot.status, student: slot.student },
      { $set: changes },
      { new: true, runValidators: true }
    ).populate('student', 'fullName studentId email');

    if (!updated) {
      throw new HttpError(409, 'This slot changed a moment ago (maybe a student just booked it). Refresh and try again.');
    }

    if (updated.student) notifyCancelledForStudent(updated, reason); // the booked student is told why

    res.json({ message: updated.student ? 'Meeting cancelled. The student was notified.' : 'Slot cancelled', slot: updated });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/advisors/office-hours/slots/:id/outcome
// body: { outcome: 'attended' | 'no_show', privateNotes?, studentSummary? }
// After the meeting has started, the advisor records what happened. It can be edited later
// (e.g. to fix a typo in the notes), but only for the advisor's own booked/finished meetings.
const OUTCOMES = ['attended', 'no_show'];
const NOTES_MAX = 2000;

async function recordOutcome(req, res, next) {
  try {
    const { outcome } = req.body;
    const privateNotes = typeof req.body.privateNotes === 'string' ? req.body.privateNotes.trim() : '';
    const studentSummary = typeof req.body.studentSummary === 'string' ? req.body.studentSummary.trim() : '';

    if (!OUTCOMES.includes(outcome)) throw new HttpError(400, 'Outcome must be attended or no_show');
    if (privateNotes.length > NOTES_MAX || studentSummary.length > NOTES_MAX) {
      throw new HttpError(400, `Notes and summary can be at most ${NOTES_MAX} characters each`);
    }
    if (outcome === 'no_show' && studentSummary) {
      throw new HttpError(400, 'A summary can only be shared for a meeting that took place');
    }

    const slot = await AdvisingSlot.findOne({ _id: req.params.id, advisor: req.user._id });
    if (!slot) throw new HttpError(404, 'Office-hour slot not found');
    if (!['booked', 'attended', 'no_show'].includes(slot.status)) {
      throw new HttpError(409, `Nobody booked this slot (it is ${slot.status}), so there is no meeting to record`);
    }
    if (slot.startsAt > new Date()) {
      throw new HttpError(409, 'You can record the outcome once the meeting has started');
    }

    const changes = { status: outcome, outcomeAt: new Date() };
    const removals = {};
    if (privateNotes) changes.privateNotes = privateNotes;
    else removals.privateNotes = 1;
    if (studentSummary) changes.studentSummary = studentSummary;
    else removals.studentSummary = 1;

    const update = { $set: changes };
    if (Object.keys(removals).length > 0) update.$unset = removals;

    // Atomic: only if it is still one of my meetings with the same student.
    const updated = await AdvisingSlot.findOneAndUpdate(
      { _id: slot._id, advisor: req.user._id, student: slot.student, status: { $in: ['booked', 'attended', 'no_show'] } },
      update,
      { new: true, runValidators: true }
    ).populate('student', 'fullName studentId email');
    if (!updated) throw new HttpError(409, 'This meeting changed a moment ago. Refresh and try again.');

    const isNewSummary = Boolean(studentSummary) && studentSummary !== (slot.studentSummary || '');
    if (isNewSummary) notifySummaryShared(updated, req.user.fullName); // only when there is something new to read

    res.json({
      message: outcome === 'attended' ? 'Meeting marked as attended' : 'Meeting marked as no-show',
      summaryShared: isNewSummary,
      slot: updated,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { createSlots, listMySlots, cancelSlot, recordOutcome, buildSlotTimes };
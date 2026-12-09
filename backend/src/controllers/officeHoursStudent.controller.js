// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// Advising-student side: see my advisor's free slots, book one, see my meetings, cancel my booking.
const AdvisingSlot = require('../models/AdvisingSlot');
const { TOPICS } = require('../models/AdvisingSlot');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { notifyMeetingBooked, notifyCancelledByStudent } = require('../services/officeHours');

const HOUR = 60 * 60 * 1000;
const CANCEL_NOTICE_HOURS = 12; // a student must cancel at least this long before the meeting
const NOTE_MAX = 500;

// What a student may see about a slot. privateNotes (advisor only) and other students'
// cancellations are never sent to a student.
const STUDENT_FIELDS = '-privateNotes -cancellations';

// The logged-in student's advisor, if they can be booked right now. Otherwise a clear reason.
async function getBookableAdvisor(student) {
  if (!student.advisor) {
    return { advisor: null, reason: "You don't have an advisor yet. The Coordinator assigns advisors." };
  }
  const advisor = await User.findById(student.advisor).select('fullName email isActive isInAdvisingSystem');
  if (!advisor || advisor.isInAdvisingSystem === false) {
    return { advisor: null, reason: "You don't have an advisor yet. The Coordinator assigns advisors." };
  }
  if (!advisor.isActive) {
    return { advisor, reason: "Your advisor's account is currently inactive, so meetings can't be booked." };
  }
  return { advisor, reason: null };
}

// The student's next booked meeting that has not started yet (or null)
function findMyUpcomingBooking(studentId) {
  return AdvisingSlot.findOne({ student: studentId, status: 'booked', startsAt: { $gt: new Date() } })
    .select(STUDENT_FIELDS)
    .populate('advisor', 'fullName email')
    .sort({ startsAt: 1 });
}

// GET /api/advisors/office-hours/available
// -> { advisor, reason, myUpcoming, slots }
async function listAvailableSlots(req, res, next) {
  try {
    const { advisor, reason } = await getBookableAdvisor(req.user);
    const myUpcoming = await findMyUpcomingBooking(req.user._id);

    let slots = [];
    if (advisor && !reason) {
      slots = await AdvisingSlot.find({ advisor: advisor._id, status: 'open', startsAt: { $gt: new Date() } })
        .select('startsAt endsAt mode location')
        .sort({ startsAt: 1 })
        .lean();
      // An online meeting link is only for the student who books that time: hide it until then
      slots = slots.map((slot) => (slot.mode === 'online' ? { ...slot, location: undefined } : slot));
    }

    res.json({
      advisor: advisor ? { fullName: advisor.fullName, email: advisor.email } : null,
      reason,
      myUpcoming,
      slots,
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/advisors/office-hours/slots/:id/book   body: { topic, note? }
async function bookSlot(req, res, next) {
  try {
    const { topic } = req.body;
    const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';

    if (!TOPICS.includes(topic)) throw new HttpError(400, 'Please choose a topic for the meeting');
    if (note.length > NOTE_MAX) throw new HttpError(400, `Note is too long (max ${NOTE_MAX} characters)`);

    const { advisor, reason } = await getBookableAdvisor(req.user);
    if (reason) throw new HttpError(409, reason);

    const upcoming = await findMyUpcomingBooking(req.user._id);
    if (upcoming) {
      throw new HttpError(409, 'You already have an upcoming meeting. Cancel it first if you want a different time.');
    }

    const now = new Date();
    const changes = { status: 'booked', student: req.user._id, topic, bookedAt: now };
    if (note) changes.studentNote = note;

    // Atomic booking: the update only happens if the slot is STILL open at this exact moment.
    // If two students click the same slot together, MongoDB applies one update first; the
    // second one no longer matches (status is 'booked'), so it gets null instead of overwriting.
    const booked = await AdvisingSlot.findOneAndUpdate(
      { _id: req.params.id, advisor: advisor._id, status: 'open', student: null, startsAt: { $gt: now } },
      { $set: changes },
      { new: true, runValidators: true }
    )
      .select(STUDENT_FIELDS)
      .populate('advisor', 'fullName email');

    if (!booked) {
      // Work out WHY, to give the student a useful message.
      const slot = await AdvisingSlot.findById(req.params.id).select('advisor status startsAt');
      if (!slot || !slot.advisor.equals(advisor._id)) throw new HttpError(404, 'Office-hour slot not found');
      if (slot.startsAt <= now) throw new HttpError(409, 'This slot has already started');
      if (slot.status === 'cancelled') throw new HttpError(409, 'Your advisor cancelled this slot');
      throw new HttpError(409, 'Someone else just booked this slot. Please choose another time.');
    }

    notifyMeetingBooked(booked, req.user); // not awaited: the student gets the answer at once

    res.status(201).json({ message: `Meeting booked with ${advisor.fullName}`, slot: booked });
  } catch (err) {
    next(err);
  }
}

// GET /api/advisors/office-hours/my-meetings?range=upcoming|past|all   (default: upcoming)
async function listMyMeetings(req, res, next) {
  try {
    const range = req.query.range || 'upcoming';
    const now = new Date();
    const filter = { student: req.user._id };

    if (range === 'upcoming') filter.endsAt = { $gte: now };
    else if (range === 'past') filter.endsAt = { $lt: now };
    else if (range !== 'all') throw new HttpError(400, 'range must be upcoming, past or all');

    const meetings = await AdvisingSlot.find(filter)
      .select(STUDENT_FIELDS)
      .populate('advisor', 'fullName email')
      .sort({ startsAt: range === 'past' ? -1 : 1 })
      .lean();

    res.json({ meetings });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/advisors/office-hours/slots/:id/cancel-booking   body: { reason? }
// The slot goes back to 'open' so another student can book it; the cancellation is kept.
async function cancelMyBooking(req, res, next) {
  try {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length > 300) throw new HttpError(400, 'Reason is too long (max 300 characters)');

    const slot = await AdvisingSlot.findOne({ _id: req.params.id, student: req.user._id });
    if (!slot) throw new HttpError(404, 'Meeting not found');
    if (slot.status !== 'booked') {
      throw new HttpError(409, `This meeting is ${slot.status.replace('_', ' ')}, so it can't be cancelled`);
    }
    if (slot.startsAt - Date.now() < CANCEL_NOTICE_HOURS * HOUR) {
      throw new HttpError(
        409,
        `Meetings can only be cancelled at least ${CANCEL_NOTICE_HOURS} hours before. Please email your advisor instead.`
      );
    }

    const cancellation = { student: req.user._id, cancelledAt: new Date() };
    if (reason) cancellation.reason = reason;
    // Keep what the meeting was about, so the coordinator still sees it after the slot is reopened
    if (slot.topic) cancellation.topic = slot.topic;
    if (slot.studentNote) cancellation.studentNote = slot.studentNote;

    // Atomic: only if it is still my booking (the advisor may have cancelled it a moment ago).
    const freed = await AdvisingSlot.findOneAndUpdate(
      { _id: slot._id, student: req.user._id, status: 'booked' },
      {
        $set: { status: 'open', student: null },
        $unset: { topic: 1, studentNote: 1, bookedAt: 1 },
        $push: { cancellations: cancellation },
      },
      { new: true }
    );
    if (!freed) throw new HttpError(409, 'This meeting changed a moment ago. Refresh and try again.');

    notifyCancelledByStudent(slot, req.user, reason); // tells the advisor the slot is free again

    res.json({ message: 'Your meeting was cancelled' });
  } catch (err) {
    next(err);
  }
}

module.exports = { listAvailableSlots, bookSlot, listMyMeetings, cancelMyBooking };
// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// Shared helpers for the feature:
//   1. Notifications (the event texts live in M2's notificationService.js EVENTS catalog)
//   2. Cancelling future meetings when a student's advisor changes (used by Reqs 12 and 14 code)
// Every function here catches its own errors: a failed notification must never break the action.
const AdvisingSlot = require('../models/AdvisingSlot');
const { notify } = require('./notificationService');

const TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';

const TOPIC_LABELS = {
  schedule_review: 'schedule review',
  extra_hours: 'extra hours',
  graduation_plan: 'graduation plan',
  probation: 'probation',
  other: 'another topic',
};

// "Tue 8 Dec, 10:20" in university time
const when = (date) =>
  new Date(date).toLocaleString('en-GB', {
    timeZone: TIMEZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

// Works whether a field is a plain id or a populated user
const idOf = (value) => (value && value._id ? value._id : value);

const meetingLink = (slot) => ({ related: { kind: 'meeting', id: String(slot._id) } });

/* ───────────── 1. Notifications ───────────── */

// Student booked -> their advisor is told who, when and why.
async function notifyMeetingBooked(slot, student) {
  try {
    await notify(
      idOf(slot.advisor),
      'MEETING_BOOKED',
      { studentName: student.fullName, studentId: student.studentId, when: when(slot.startsAt), topicLabel: TOPIC_LABELS[slot.topic] },
      meetingLink(slot)
    );
  } catch (err) {
    console.error('[office-hours] booked notification failed:', err.message);
  }
}

// Student cancelled -> their advisor is told the slot is free again.
async function notifyCancelledByStudent(slot, student, reason) {
  try {
    await notify(
      idOf(slot.advisor),
      'MEETING_CANCELLED_BY_STUDENT',
      { studentName: student.fullName, studentId: student.studentId, when: when(slot.startsAt), reason },
      meetingLink(slot)
    );
  } catch (err) {
    console.error('[office-hours] student-cancel notification failed:', err.message);
  }
}

// Advisor (or the system) cancelled a booked meeting -> the student is told why.
async function notifyCancelledForStudent(slot, reason, nextStep) {
  try {
    await notify(idOf(slot.student), 'MEETING_CANCELLED_BY_ADVISOR', { when: when(slot.startsAt), reason, nextStep }, meetingLink(slot));
  } catch (err) {
    console.error('[office-hours] advisor-cancel notification failed:', err.message);
  }
}

// Advisor shared a new or changed summary -> the student is told to read it.
async function notifySummaryShared(slot, advisorName) {
  try {
    await notify(idOf(slot.student), 'MEETING_SUMMARY_SHARED', { advisorName, when: when(slot.startsAt) }, meetingLink(slot));
  } catch (err) {
    console.error('[office-hours] summary notification failed:', err.message);
  }
}

/* ───────────── 2. When a student's advisor changes ───────────── */

// Cancels the given future slots (open or booked) and tells each booked student.
// Returns how many BOOKED meetings were cancelled.
async function cancelFutureSlots(filter, cancelledBy, reason, nextStep) {
  const now = new Date();
  const future = { ...filter, status: { $in: ['open', 'booked'] }, startsAt: { $gt: now } };

  const booked = await AdvisingSlot.find({ ...future, status: 'booked' }).select('student startsAt');
  await AdvisingSlot.updateMany(future, {
    $set: { status: 'cancelled', cancelledBy, cancelledAt: now, cancelReason: reason },
  });

  booked.forEach((slot) => notifyCancelledForStudent(slot, reason, nextStep)); // not awaited: never blocks the Coordinator
  return booked.length;
}

// Req 12: the advisor was removed from the advising system -> all their future office hours end.
async function cancelAdvisorFutureSlots(advisorId, cancelledBy) {
  try {
    return await cancelFutureSlots(
      { advisor: advisorId },
      cancelledBy,
      'Your advisor is no longer in the advising system',
      'You can book again once a new advisor is assigned.'
    );
  } catch (err) {
    console.error('[office-hours] cancelling a removed advisor\'s slots failed:', err.message);
    return 0;
  }
}

// Req 14: the student got a new advisor -> their booked meetings with the OLD advisor are cancelled.
// The old advisor's other slots stay open for their other students.
async function cancelStudentMeetingsWithAdvisor(studentId, oldAdvisorId, cancelledBy) {
  try {
    return await cancelFutureSlots(
      { advisor: oldAdvisorId, student: studentId },
      cancelledBy,
      'You were assigned a new advisor',
      'Please book a meeting with your new advisor.'
    );
  } catch (err) {
    console.error('[office-hours] cancelling meetings after reassignment failed:', err.message);
    return 0;
  }
}

module.exports = {
  notifyMeetingBooked,
  notifyCancelledByStudent,
  notifyCancelledForStudent,
  notifySummaryShared,
  cancelAdvisorFutureSlots,
  cancelStudentMeetingsWithAdvisor,
};

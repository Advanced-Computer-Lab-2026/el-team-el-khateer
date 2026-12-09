/**
 * services/notificationService.js
 *
 * Everything for the notifications feature on the server, in one file:
 *   1. Event catalog      (what can be sent, to whom, on which channel)
 *   2. Sending + email    (Req 13, 117, 118, 119, 120)
 *   3. Reading            (Req 5)
 *   4. Scheduled jobs     (Req 118, 121)
 */
const mongoose = require('mongoose');

const Notification = require('../models/Notifications');
const User = require('../models/User');
const emailService = require('./emailService'); // shared stub; real SMTP is added there (Req 2)

/* ═══════════ 1. EVENT CATALOG ═══════════ */
/**
 * Notification event catalog.
 *
 * Each event declares:
 *   req          which requirement it satisfies
 *   roles        who may receive it
 *   studentTypes (students only) which student type may receive it  -> Req 117
 *   channels     'inApp' and/or 'email'
 *   template     (payload) => { title, message }
 *
 * These values match models/User.js (lowercase roles and student types).
 */
const ROLES = {
  STUDENT: 'student',
  ADVISOR: 'advisor',
  COORDINATOR: 'coordinator',
  ADMINISTRATOR: 'administrator',
};

const STUDENT_TYPES = {
  NORMAL: 'normal',
  ADVISING: 'advising',
};

const { STUDENT, ADVISOR, COORDINATOR } = ROLES;
const { NORMAL, ADVISING } = STUDENT_TYPES;

const IN_APP = ['inApp'];
const BOTH = ['inApp', 'email'];

// Small helpers so templates stay readable
const who = (p) => (p.studentName ? `${p.studentName}${p.studentId ? ` (${p.studentId})` : ''}` : 'A student');
const decision = (p) => (p.decision || '').toLowerCase();
const note = (p) => (p.note ? ` Note: ${p.note}` : '');
const egp = (n) => (n !== undefined ? `EGP ${Number(n).toLocaleString('en-US')}` : '');
// Sprint 3 (M3): ends a reason typed by a user with a full stop if it has none
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

const EVENTS = {
  /* ───────────── Req 13: Advisor added / removed (email) ───────────── */
  ADVISOR_ADDED: {
    req: 13,
    roles: [ADVISOR],
    channels: ['email'],
    template: () => ({
      title: 'You were added to the advising system',
      message: 'You have been added as an advisor. You can now log in and manage your advising students.',
    }),
  },
  ADVISOR_REMOVED: {
    req: 13,
    roles: [ADVISOR],
    channels: ['email'], // a removed advisor may no longer be able to log in
    template: () => ({
      title: 'You were removed from the advising system',
      message: 'You have been removed as an advisor. Your previous actions remain in the schedule activity history.',
    }),
  },

  /* ───────────── Req 117: Normal students (group swaps only) ───────────── */
  SWAP_REQUEST_AVAILABLE: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [NORMAL],
    channels: IN_APP,
    template: (p) => ({
      title: 'A group swap you can complete is open',
      message: `A student in group ${p.requesterGroup || '—'} wants to swap into your group (${p.yourGroup || '—'}). Open the swap list to complete it.`,
    }),
  },
  SWAP_COMPLETED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [NORMAL],
    channels: IN_APP,
    template: (p) => ({
      title: 'Group swap completed',
      message: `Your whole-schedule swap is complete. You are now in group ${p.newGroup || '—'}.`,
    }),
  },
  SWAP_CHAIN_COMPLETED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [NORMAL],
    channels: IN_APP,
    template: (p) => ({
      title: 'Chain swap completed',
      message: `A chain swap between ${p.chainSize || 'several'} students went through and your swap request is closed. You are now in group ${p.newGroup || '—'}.`,
    }),
  },

  /* ───────────── Req 117: Advising students ───────────── */
  SCHEDULE_READY_FOR_REVIEW: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: () => ({
      title: 'Your schedule is ready for review',
      message: 'Your draft schedule is complete. Review it and submit any slot-change requests before the advising deadline.',
    }),
  },
  SLOT_CHANGE_DECISION: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: `Slot-change request ${decision(p)}`,
      message: `Your request for ${p.courseCode || 'a course'} was ${decision(p)}.${note(p)}`,
    }),
  },
  SCHEDULE_PROCESSED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: () => ({
      title: 'Your schedule has been processed',
      message: 'Your schedule is final. You can view and download it now.',
    }),
  },
  SCHEDULE_REOPENED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: 'Your schedule was reopened',
      message: `Your processed schedule was reopened and is hidden until it is ready again.${p.reason ? ` Reason: ${p.reason}` : ''}`,
    }),
  },
  EXTRA_HOURS_DECISION: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: `Extra-hours request ${decision(p)}`,
      message:
        decision(p) === 'approved'
          ? `Your extra-hours request was approved${p.amount !== undefined ? ` (total ${egp(p.amount)})` : ''}. Choose how to pay: now or with your next installment.`
          : `Your extra-hours request was rejected.${note(p)}`,
    }),
  },
  PAYMENT_SUCCEEDED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: 'Payment received',
      message: `Your payment${p.amount !== undefined ? ` of ${egp(p.amount)}` : ''} was successful. Your extra hours are now active.`,
    }),
  },
  PAYMENT_FAILED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: () => ({
      title: 'Payment failed',
      message: 'Your payment did not go through. You can retry it from your extra-hours request.',
    }),
  },
  DEFERRED_CHARGE_CONFIRMED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: 'Added to your next installment',
      message: `${p.amount !== undefined ? `${egp(p.amount)} ` : 'The amount '}will be added to your next university installment. Your extra hours are now active.`,
    }),
  },
  REFUND_ISSUED: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: p.toWallet === false ? 'Deferred charge cancelled' : 'Refund added to your wallet',
      message:
        p.toWallet === false
          ? 'Your unpaid deferred charge was removed from your next installment.'
          : `${p.amount !== undefined ? egp(p.amount) : 'Your payment'} was refunded to your wallet.`,
    }),
  },
  GRADUATION_PLAN_DECISION: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    // Only acceptance is sent: a rejected plan goes back to the advisor as a
    // private draft and the student never sees it (Req 113, 114).
    template: () => ({
      title: 'Graduation plan accepted',
      message: 'Your graduation plan was accepted. You can view it now.',
    }),
  },
  EXIT_EXAM_DECISION: {
    req: 117,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: `Exit-exam request ${decision(p)}`,
      message: `The exit-exam request for ${p.courseCode || 'your remaining course'} was ${decision(p)}.${note(p)}`,
    }),
  },

  /* ───────────── Req 118: Probation warning (email) ───────────── */
  PROBATION_WARNING: {
    req: 118,
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: BOTH,
    template: () => ({
      title: 'Academic probation warning',
      message:
        'You have been on academic probation for two consecutive semesters. ' +
        'If you do not leave probation in the following semester, you may be exposed to termination from the university. ' +
        'Please contact your advisor.',
    }),
  },

  /* ───────────── Req 119: Advisor ───────────── */
  STUDENT_ASSIGNED: {
    req: 119,
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'New advising student assigned',
      message: `${who(p)} has been assigned to you.`,
    }),
  },
  SLOT_CHANGE_SUBMITTED: {
    req: 119,
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'New slot-change request',
      message: `${who(p)} requested a change for ${p.courseCode || 'a course'}${p.componentType ? ` (${p.componentType})` : ''}.`,
    }),
  },
  SLOT_CHANGE_WITHDRAWN: {
    req: 119,
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Slot-change request withdrawn',
      message: `${who(p)} withdrew their slot-change request for ${p.courseCode || 'a course'}.`,
    }),
  },

  // Decisions on the Advisor's own requests (docs/EVENTS.md). Not in the Req 119 list, but the Advisor asked for them.
  REMOVAL_DECIDED: {
    req: 119,
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: `Mandatory-course removal ${decision(p)}`,
      message: `Your request to remove ${p.courseCode || 'a mandatory course'} for ${who(p)} was ${decision(p)}.`,
    }),
  },
  EXIT_EXAM_DECIDED_ADVISOR: {
    req: 119,
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: `Exit-exam request ${decision(p)}`,
      message: `The exit-exam request for ${who(p)}${p.courseCode ? ` (${p.courseCode})` : ''} was ${decision(p)}.${note(p)}`,
    }),
  },
  GRADUATION_PLAN_DECIDED_ADVISOR: {
    req: 119,
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: `Graduation plan ${decision(p)}`,
      message: `The graduation plan for ${who(p)} was ${decision(p)}.${note(p)}`,
    }),
  },

  /* ───────────── Req 120: Coordinator ───────────── */
  GRADUATION_PLAN_SUBMITTED: {
    req: 120,
    roles: [COORDINATOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Graduation plan awaiting decision',
      message: `${p.advisorName || 'An advisor'} submitted a graduation plan for ${who(p)}.`,
    }),
  },
  EXIT_EXAM_REQUESTED: {
    req: 120,
    roles: [COORDINATOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Exit-exam request needs action',
      message: `${p.advisorName || 'An advisor'} requested an exit exam for ${who(p)}${p.courseCode ? ` (${p.courseCode})` : ''}.`,
    }),
  },
  REMOVAL_REQUESTED: {
    req: 120,
    roles: [COORDINATOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Mandatory-course removal needs action',
      message: `${p.advisorName || 'An advisor'} asked to remove ${p.courseCode || 'a mandatory course'} for ${who(p)}.`,
    }),
  },
  EXTRA_HOURS_REQUESTED: {
    req: 120,
    roles: [COORDINATOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Extra-hours request needs action',
      message: `${p.advisorName || 'An advisor'} requested ${p.hours !== undefined ? `${p.hours} extra hours` : 'extra hours'} for ${who(p)}.`,
    }),
  },
  FINANCIAL_REVERSAL_REQUESTED: {
    req: 120,
    roles: [COORDINATOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Financial reversal needs action',
      message: `A refund or deferred-charge cancellation is waiting for ${who(p)}${p.amount !== undefined ? ` (${egp(p.amount)})` : ''}.`,
    }),
  },

  /* ───────────── Req 121: Advising-deadline reminders ───────────── */
  ADVISING_DEADLINE_REMINDER: {
    req: 121,
    roles: [ADVISOR, COORDINATOR],
    channels: IN_APP,
    template: (p) => ({
      title: `Advising deadline in ${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'}`,
      message: p.count !== undefined
        ? `${p.count} assigned schedule${p.count === 1 ? ' is' : 's are'} still open.`
        : `${who(p)} still has an open schedule.`,
    }),
  },

  /* ───────────── Sprint 3 (M3): Advisor office hours & meetings ───────────── */
  MEETING_BOOKED: {
    req: 'S3',
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'New meeting booked',
      message: `${who(p)} booked a meeting with you on ${p.when || '—'}${p.topicLabel ? ` about ${p.topicLabel}` : ''}.`,
    }),
  },
  MEETING_CANCELLED_BY_STUDENT: {
    req: 'S3',
    roles: [ADVISOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Meeting cancelled by student',
      message: `${who(p)} cancelled the meeting on ${p.when || '—'}.${p.reason ? ` Reason: ${sentence(p.reason)}` : ''} The slot is open again.`,
    }),
  },
  MEETING_CANCELLED_BY_ADVISOR: {
    req: 'S3',
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: 'Your meeting was cancelled',
      // nextStep: the code can replace the usual last sentence (e.g. after a change of advisor)
      message: `Your meeting on ${p.when || '—'} was cancelled.${p.reason ? ` Reason: ${sentence(p.reason)}` : ''} ${p.nextStep || 'You can book another time.'}`,
    }),
  },
  MEETING_SUMMARY_SHARED: {
    req: 'S3',
    roles: [STUDENT],
    studentTypes: [ADVISING],
    channels: IN_APP,
    template: (p) => ({
      title: 'Meeting summary from your advisor',
      message: `${p.advisorName || 'Your advisor'} shared a summary of your meeting on ${p.when || '—'}. Open My meetings to read it.`,
    }),
  },

  /* ───────────── Sprint 3 (Reem): Quiz Calendar — every student taking the course, both types ───────────── */
  QUIZ_SCHEDULED: {
    req: 'S3',
    roles: [STUDENT],
    channels: IN_APP,
    template: (p) => ({
      title: `New quiz: ${p.courseCode || 'a course'} ${p.title || ''}`.trim(),
      message: `${p.title || 'A quiz'} for ${p.courseCode || 'your course'} is on ${p.when || '—'} in ${p.room || '—'}. It is on your quiz calendar.`,
    }),
  },
  QUIZ_UPDATED: {
    req: 'S3',
    roles: [STUDENT],
    channels: IN_APP,
    template: (p) => ({
      title: `Quiz changed: ${p.courseCode || 'a course'} ${p.title || ''}`.trim(),
      message: `${p.title || 'A quiz'} for ${p.courseCode || 'your course'} is now on ${p.when || '—'} in ${p.room || '—'}.${p.changes ? ` Changed: ${p.changes}.` : ''}`,
    }),
  },
  QUIZ_CANCELLED: {
    req: 'S3',
    roles: [STUDENT],
    channels: IN_APP,
    template: (p) => ({
      title: `Quiz cancelled: ${p.courseCode || 'a course'} ${p.title || ''}`.trim(),
      message: `${p.title || 'The quiz'} for ${p.courseCode || 'your course'} on ${p.when || '—'} was cancelled.${p.reason ? ` Reason: ${sentence(p.reason)}` : ''}`,
    }),
  },

  /* ───────────── Sprint 3 (Reem): Quiz Clash Response ───────────── */
  QUIZ_CLASH_REPORTED: {
    req: 'S3',
    roles: [COORDINATOR],
    channels: IN_APP,
    template: (p) => ({
      title: 'Quiz clash reported',
      message: `${who(p)} reported that ${p.quizA || 'two quizzes'} and ${p.quizB || ''} overlap on ${p.when || '—'}. Open Quiz clashes to answer it once for everyone affected.`,
    }),
  },
  QUIZ_CLASH_DECISION: {
    req: 'S3',
    roles: [STUDENT],
    channels: IN_APP,
    template: (p) => ({
      title: p.decision === 'makeup' ? 'Quiz clash: makeup scheduled' : 'Quiz clash: answer from the coordinator',
      message:
        p.decision === 'makeup'
          ? `${p.quizA} and ${p.quizB} overlap on ${p.when || '—'}. Take ${p.makeupQuiz} as a makeup on ${p.makeupWhen} in ${p.makeupRoom}.${p.note ? ` ${sentence(p.note)}` : ''}`
          : `${p.quizA} and ${p.quizB} on ${p.when || '—'}: no change.${p.note ? ` ${sentence(p.note)}` : ''}`,
    }),
  },
};

/* ═══════════ 2-3. SENDING, EMAIL AND READING ═══════════ */

/* ─────────────────────────── Email (Req 13, 118) ─────────────────────────── */

/**
 * Sends through the shared emailService. Never throws: a mail failure must not
 * break the action that triggered the notification.
 */
async function deliverEmail(to, subject, text) {
  try {
    await emailService.sendEmail({ to, subject, text });
    return true;
  } catch (err) {
    console.error(`[notifications] email to ${to} failed:`, err.message);
    return false;
  }
}

/* ─────────────────────────── Sending ─────────────────────────── */

/**
 * Is this recipient allowed to receive this event?
 * Role check + Req 117: students only get events for their own student type.
 */
function isRelevant(recipient, event) {
  if (!event.roles.includes(recipient.role)) return false;
  if (recipient.role === ROLES.STUDENT && event.studentTypes) {
    return event.studentTypes.includes(recipient.studentType);
  }
  return true;
}

/**
 * Send one notification to one user.
 *
 *   await notify(advisorId, 'STUDENT_ASSIGNED', { studentName, studentId },
 *                { related: { kind: 'student', id: studentId } });
 *
 * opts.related    { kind, id }  lets the UI link to the item
 * opts.dedupeKey  string        skip if this recipient already got this key
 *
 * Never throws. Returns the created Notification, or null when nothing was
 * stored (irrelevant recipient, duplicate, email-only event, or an error).
 */
async function notify(recipientId, type, payload = {}, opts = {}) {
  try {
    const event = EVENTS[type];
    if (!event) throw new Error(`Unknown notification type "${type}"`);

    const recipient = await User.findById(recipientId).select(
      'fullName email role studentType isActive'
    );
    if (!recipient || recipient.isActive === false || !isRelevant(recipient, event)) return null;

    const { title, message } = event.template(payload);
    let notification = null;

    if (event.channels.includes('inApp')) {
      try {
        notification = await Notification.create({
          recipient: recipient._id,
          type,
          title,
          message,
          related: opts.related,
          dedupeKey: opts.dedupeKey ? `${opts.dedupeKey}:${recipient._id}` : undefined,
        });
      } catch (err) {
        if (err.code === 11000) return null; // already sent
        throw err;
      }
    }

    if (event.channels.includes('email') && recipient.email) {
      await deliverEmail(recipient.email, title, message);
    }

    return notification;
  } catch (err) {
    console.error(`[notifications] notify(${type}) failed:`, err.message);
    return null;
  }
}

/** Send the same event to several users. */
async function notifyMany(recipientIds, type, payload = {}, opts = {}) {
  const results = await Promise.all(
    recipientIds.map((id) => notify(id, type, payload, opts))
  );
  return results.filter(Boolean);
}

/** Send to every active user with a role, e.g. all Coordinators (Req 120). */
async function notifyRole(role, type, payload = {}, opts = {}) {
  const users = await User.find({ role, isActive: { $ne: false } }).select('_id');
  return notifyMany(users.map((u) => u._id), type, payload, opts);
}

/* ─────────────────────────── Reading (Req 5) ─────────────────────────── */

async function getUserNotifications(userId, { unreadOnly = false, page = 1, limit = 20 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);

  const filter = { recipient: userId };
  if (unreadOnly) filter.isRead = false;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: userId, isRead: false }),
  ]);

  return {
    items,
    total,
    unreadCount,
    page: safePage,
    pages: Math.max(Math.ceil(total / safeLimit), 1),
  };
}

function getUnreadCount(userId) {
  return Notification.countDocuments({ recipient: userId, isRead: false });
}

/** Marks one of the user's own notifications as read. Returns null if it isn't theirs. */
async function markAsRead(userId, notificationId) {
  if (!mongoose.isValidObjectId(notificationId)) return null;

  return Notification.findOneAndUpdate(
    { _id: notificationId, recipient: userId },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  ).lean();
}

async function markAllAsRead(userId) {
  const res = await Notification.updateMany(
    { recipient: userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return res.modifiedCount;
}

/* ═══════════ 4. SCHEDULED JOBS ═══════════ */

/* ════════════════════════════════════════════════════════════════════
 * ADAPTER: these belong to other branches. If their names differ, change
 * them HERE and nothing else. Until those models exist the jobs skip
 * themselves instead of crashing the server.
 *
 *   models/Term.js               advisingDeadline, termStart, termEnd  (confirmed)
 *   User.consecutiveProbationSemesters   (cached by runProbationWarnings from the academic history)
 * ════════════════════════════════════════════════════════════════════ */
function loadModel(path) {
  try {
    return require(path);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') return null;
    throw err;
  }
}
const getTerm = () => loadModel('../models/Term');

const TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';

/* Req 121 (advising-deadline reminders) lives in jobs/advisingReminders.js (M6). It reuses the
 * ADVISING_DEADLINE_REMINDER event above and notify() / notifyRole(). */

/* ─────────────── Req 118: warning after 2 consecutive probation semesters ─────────────── */

async function runProbationWarnings(now = new Date()) {
  const Term = getTerm();
  const currentTerm = Term
    ? await Term.findOne({ termStart: { $lte: now }, termEnd: { $gte: now } })
    : null;

  // Standing comes from the stored GPA / standing (the same rule as the credit-hour allowance), and the
  // number of consecutive probation semesters is worked out from the academic history on every run
  // (services/probation.js), so no stored counter has to be kept up to date by hand.
  const { isProbation } = require('./creditHours');
  const { consecutiveProbationSemesters } = require('./probation');
  const candidates = await User.find({
    role: ROLES.STUDENT,
    studentType: STUDENT_TYPES.ADVISING,
    isActive: { $ne: false },
    $or: [{ gpa: { $gte: 3.7 } }, { academicStanding: 'Probation' }],
  }).select('_id gpa academicStanding consecutiveProbationSemesters');

  let sent = 0;
  for (const student of candidates) {
    if (!isProbation(student)) continue;
    const { count } = await consecutiveProbationSemesters(student);
    if (count !== (student.consecutiveProbationSemesters || 0)) {
      // Keep the stored value (shown on the student pages) in step with the history.
      await User.updateOne({ _id: student._id }, { $set: { consecutiveProbationSemesters: count } });
    }
    if (count !== 2) continue; // exactly the second consecutive semester
    const result = await notify(student._id, 'PROBATION_WARNING', {}, {
      // once per student per term, so a daily job never repeats the email
      dedupeKey: `probation-warning:${currentTerm ? currentTerm._id : 'no-term'}`,
    });
    if (result) {
      sent += 1;
      await User.updateOne({ _id: student._id }, { $set: { lastProbationWarningSentAt: new Date() } });
    }
  }
  return { checked: candidates.length, sent };
}

/* ─────────────── Scheduler ─────────────── */

function startNotificationJobs() {
  const cron = require('node-cron');
  const guard = (name, fn) => async () => {
    try {
      const result = await fn();
      console.log(`[jobs] ${name}:`, result);
    } catch (err) {
      console.error(`[jobs] ${name} failed:`, err);
    }
  };

  cron.schedule('0 9 * * *', guard('probation warnings', runProbationWarnings), { timezone: TIMEZONE });
  console.log(`[jobs] notification jobs scheduled (${TIMEZONE})`);
}

module.exports = {
  // sending (call these from other features)
  notify,
  notifyMany,
  notifyRole,
  // reading (used by the controller)
  getUserNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  // scheduled jobs
  startNotificationJobs,
  runProbationWarnings,
  // constants
  EVENTS,
  ROLES,
  STUDENT_TYPES,
};

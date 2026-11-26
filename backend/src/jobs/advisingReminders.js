// Owner: M6 - Requirement 121 - remind Advisors and Coordinators before the advising deadline
// about assigned schedules that are still open (not processed yet).
//
// - Runs every day at 08:00 (university time zone) with node-cron.
// - Sends on the days in REMINDER_DAYS_BEFORE (3 days and 1 day before the deadline).
// - Advisor: one reminder per open schedule of a student assigned to them.
// - Coordinator: one summary with the number of open schedules.
// - Uses M2's ADVISING_DEADLINE_REMINDER event and notify(), so it looks like every other notification.
// - Every reminder has a dedupeKey, so running twice on the same day never sends it twice.
//   The keys match the ones in notificationService.runAdvisingDeadlineReminders on purpose.
const cron = require('node-cron');
const Term = require('../models/Term');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const User = require('../models/User');
const { notify, notifyRole, ROLES } = require('../services/notificationService');

const TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';
const REMINDER_DAYS_BEFORE = [3, 1];
const OPEN_STATUSES = ['draft', 'ready_for_review']; // everything except 'processed'
const DAY_MS = 24 * 60 * 60 * 1000;

// Calendar day ("2026-11-16") of a moment in the university time zone.
function dayInTimezone(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(date);
}

// Whole calendar days from `now` to `deadline` in the university time zone (0 = deadline is today).
function daysUntil(deadline, now) {
  return Math.round((Date.parse(dayInTimezone(deadline)) - Date.parse(dayInTimezone(now))) / DAY_MS);
}

// Terms whose advising deadline is exactly 3 or 1 days away, with the open schedules each advisor must be reminded of.
async function collectReminders(now = new Date()) {
  const horizon = new Date(now.getTime() + (Math.max(...REMINDER_DAYS_BEFORE) + 1) * DAY_MS);
  const terms = await Term.find({ advisingDeadline: { $gte: new Date(now.getTime() - DAY_MS), $lte: horizon } }).lean();

  const result = [];
  for (const term of terms) {
    const daysLeft = daysUntil(term.advisingDeadline, now);
    if (!REMINDER_DAYS_BEFORE.includes(daysLeft)) continue;

    const schedules = await AdvisingSchedule.find({ term: term._id, status: { $in: OPEN_STATUSES } })
      .populate({
        path: 'student',
        select: 'fullName studentId advisor isActive',
        populate: { path: 'advisor', select: 'fullName email role isActive isInAdvisingSystem' },
      })
      .lean();

    // Only schedules of active students whose advisor is active and still in the advising system.
    const open = schedules
      .filter((s) => s.student && s.student.isActive !== false)
      .map((s) => ({ schedule: s, student: s.student, advisor: s.student.advisor }))
      .filter(
        ({ advisor }) =>
          advisor && advisor.role === 'advisor' && advisor.isActive !== false && advisor.isInAdvisingSystem !== false
      );

    result.push({ term, daysLeft, open, openTotal: schedules.length });
  }
  return result;
}

// Sends the reminders. Safe to run more than once a day (dedupeKey).
async function runAdvisingReminders(now = new Date()) {
  const due = await collectReminders(now);
  const summary = { terms: [], sent: 0 };

  for (const { term, daysLeft, open, openTotal } of due) {
    let sent = 0;

    for (const { schedule, student, advisor } of open) {
      const created = await notify(
        advisor._id,
        'ADVISING_DEADLINE_REMINDER',
        { daysLeft, studentName: student.fullName, studentId: student.studentId },
        {
          related: { kind: 'schedule', id: String(schedule._id) },
          dedupeKey: `deadline-reminder:${schedule._id}:${daysLeft}`,
        }
      );
      if (created) sent += 1;
    }

    if (openTotal > 0) {
      const created = await notifyRole(
        ROLES.COORDINATOR,
        'ADVISING_DEADLINE_REMINDER',
        { daysLeft, count: openTotal },
        { dedupeKey: `deadline-reminder-digest:${term._id}:${daysLeft}` }
      );
      sent += created.length;
    }

    summary.terms.push({ term: `${term.season} ${term.academicYear}`, daysLeft, openSchedules: openTotal, sent });
    summary.sent += sent;
  }
  return summary;
}

let task = null;

// Called once from server.js after the database is connected.
function startAdvisingReminders() {
  if (task) return task;
  task = cron.schedule(
    '0 8 * * *',
    async () => {
      try {
        console.log('[jobs] advising reminders (req 121):', await runAdvisingReminders());
      } catch (err) {
        console.error('[jobs] advising reminders (req 121) failed:', err);
      }
    },
    { timezone: TIMEZONE }
  );
  console.log(`[jobs] advising reminders scheduled daily at 08:00 (${TIMEZONE})`);
  return task;
}

module.exports = { startAdvisingReminders, runAdvisingReminders, collectReminders, daysUntil, REMINDER_DAYS_BEFORE };

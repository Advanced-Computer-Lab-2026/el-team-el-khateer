const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { HttpError } = require('../middleware/errorHandler');
const { collectReminders, runAdvisingReminders, REMINDER_DAYS_BEFORE } = require('../jobs/advisingReminders');

// Owner: M6   |   Requirements: 121
// The reminders themselves are sent by the daily job in jobs/advisingReminders.js.
// These endpoints let a Coordinator / Administrator check or trigger it without waiting for 08:00.
router.use(protect, authorize('coordinator', 'administrator'));

// ?date=2026-11-20 checks a different day (default: now).
function readDate(query) {
  if (!query.date) return new Date();
  const date = new Date(query.date);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, 'date must look like 2026-11-20');
  return date;
}

// GET /api/reminders/preview?date=   who would be reminded on that day (nothing is sent)
router.get('/preview', async (req, res, next) => {
  try {
    const due = await collectReminders(readDate(req.query));
    res.json({
      reminderDaysBefore: REMINDER_DAYS_BEFORE,
      terms: due.map(({ term, daysLeft, open, openTotal }) => ({
        term: `${term.season} ${term.academicYear}`,
        advisingDeadline: term.advisingDeadline,
        daysLeft,
        openSchedules: openTotal,
        advisorReminders: open.map(({ schedule, student, advisor }) => ({
          scheduleId: schedule._id,
          status: schedule.status,
          student: { fullName: student.fullName, studentId: student.studentId },
          advisor: { fullName: advisor.fullName, email: advisor.email },
        })),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/reminders/run?date=   send the reminders now (already-sent ones are skipped)
router.post('/run', async (req, res, next) => {
  try {
    res.json(await runAdvisingReminders(readDate(req.query)));
  } catch (err) {
    next(err);
  }
});

module.exports = router;

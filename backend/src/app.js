const express = require('express');
const cors = require('cors');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const passwordRoutes = require('./routes/password.routes');
const app = express();

app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// Every feature route file is mounted here ONCE by M1.
// Teammates only edit their own route file - never this list.
app.use('/api/auth', require('./routes/auth.routes'));                    // M1 (reqs 1, 3, 10)
app.use('/api/password', require('./routes/password.routes'));            // M2 (req 2)
app.use('/api/notifications', require('./routes/notifications.routes'));  // M2 (req 5)
app.use('/api/profile', require('./routes/profile.routes'));              // M3 (req 4)
app.use('/api/advisors', require('./routes/advisors.routes'));            // M3 (reqs 11, 12, 14, 15)
app.use('/api/students', require('./routes/students.routes'));            // M4 (reqs 6-8) + M5 (req 9)
app.use('/api/advising-students', require('./routes/advisingStudents.routes')); // M5 (reqs 50-53)
app.use('/api/terms', require('./routes/terms.routes'));                  // M6 (reqs 16, 17)
app.use('/api/courses', require('./routes/courses.routes'));              // M6 (reqs 18-21) + M7 (req 128 import)
app.use('/api/offerings', require('./routes/offerings.routes'));          // M7 (reqs 22, 23, 25-27)
app.use('/api/templates', require('./routes/templates.routes'));          // M8 (reqs 28-30)
app.use('/api/preferences', require('./routes/preferences.routes'));      // M8 (reqs 57, 58)
app.use('/api/wallet', require('./routes/wallet.routes'));                // M8 (req 89)
app.use('/api/schedule', require('./routes/schedule.routes'));            // M9 (reqs 31-34, 49)
app.use('/api/history', require('./routes/history.routes')); 
app.use('/api/transcript', require('./routes/transcript.routes'));         // M10 (req 55)           // M10 (reqs 54-56, 61)
app.use('/api/password', passwordRoutes);
// --- Sprint 2 mounts (added once by M1) ---
app.use('/api/schedule-lifecycle', require('./routes/scheduleLifecycle.routes')); // M1
app.use('/api/schedule-history', require('./routes/scheduleHistory.routes')); // M1 (123-125) + M6 (126 export)
app.use('/api/extra-hours', require('./routes/extraHours.routes')); // M2
app.use('/api/extra-hours-review', require('./routes/extraHoursReview.routes')); // M2
app.use('/api/probation', require('./routes/probation.routes')); // M2
app.use('/api/extra-hours-student', require('./routes/extraHoursStudent.routes')); // M3
app.use('/api/graduation-plan-submit', require('./routes/graduationPlanSubmit.routes')); // M3
app.use('/api/exit-exams', require('./routes/exitExams.routes')); // M3
app.use('/api/exit-exam-decisions', require('./routes/exitExamDecisions.routes')); // M3
app.use('/api/advising-info', require('./routes/advisingInfo.routes')); // M4
app.use('/api/financial-records', require('./routes/financialRecords.routes')); // M4 (98) + M8 (99, 100) + M6 (127 export)
app.use('/api/graduation-plan-review', require('./routes/graduationPlanReview.routes')); // M4
app.use('/api/dashboard', require('./routes/dashboard.routes')); // M4
app.use('/api/draft-courses', require('./routes/draftCourses.routes')); // M5
app.use('/api/slot-change-review', require('./routes/slotChangeReview.routes')); // M5
app.use('/api/eligible-courses', require('./routes/eligibleCourses.routes')); // M6
app.use('/api/schedule-validation', require('./routes/scheduleValidation.routes')); // M6
app.use('/api/slot-edit', require('./routes/slotEdit.routes')); // M6
app.use('/api/reminders', require('./routes/reminders.routes')); // M6
app.use('/api/schedule-slots', require('./routes/scheduleSlots.routes')); // M7
app.use('/api/slot-change-decisions', require('./routes/slotChangeDecisions.routes')); // M7
app.use('/api/financial-record-details', require('./routes/financialRecordDetails.routes')); // M7
app.use('/api/advising-schedules', require('./routes/advisingSchedules.routes')); // M8
app.use('/api/extra-hours-payments', require('./routes/extraHoursPayments.routes')); // M8
app.use('/api/financial-reversals', require('./routes/financialReversals.routes')); // M8
app.use('/api/swaps', require('./routes/swaps.routes')); // M9
app.use('/api/slot-change-requests', require('./routes/slotChangeRequests.routes')); // M9
app.use('/api/calendar', require('./routes/calendar.routes')); // M9
app.use('/api/mandatory-courses', require('./routes/mandatoryCourses.routes')); // M10
app.use('/api/mandatory-removals', require('./routes/mandatoryRemovals.routes')); // M10
app.use('/api/graduation-plans', require('./routes/graduationPlans.routes')); // M10
app.use('/api/schedulepal', require('./routes/schedulePal.routes')); // M2 (SchedulePal, extra feature on req 57)
// --- Sprint 3 mounts ---
app.use('/api/quizzes', require('./routes/quizzes.routes')); // Reem (Quiz Calendar)
app.use('/api/quiz-clashes', require('./routes/quizClashes.routes')); // Reem (Quiz Clash Response)

app.use(notFound);
app.use(errorHandler);
app.use(express.json());
module.exports = app;

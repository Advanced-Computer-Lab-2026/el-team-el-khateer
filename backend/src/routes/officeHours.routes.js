const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const { createSlots, listMySlots, cancelSlot, recordOutcome } = require('../controllers/officeHours.controller');
const {
  listAvailableSlots,
  bookSlot,
  listMyMeetings,
  cancelMyBooking,
} = require('../controllers/officeHoursStudent.controller');
const { getAdvisingOverview, getAdvisorMeetings } = require('../controllers/officeHoursOverview.controller');

// Owner: M3 | Sprint 3 extra feature: Advisor Office Hours & Meetings
// Mounted inside advisors.routes.js at /office-hours, so every path below starts with /api/advisors/office-hours

const advisorOnly = [protect, authorize('advisor')];
const advisingStudentOnly = [protect, authorizeStudentType('advising')];
const coordinatorOnly = [protect, authorize('coordinator')];

// ---- Advisor: my office hours ----
router.post('/slots', advisorOnly, createSlots);              // POST  /api/advisors/office-hours/slots
router.get('/slots/mine', advisorOnly, listMySlots);          // GET   /api/advisors/office-hours/slots/mine?range=upcoming
router.patch('/slots/:id/cancel', advisorOnly, cancelSlot);   // PATCH /api/advisors/office-hours/slots/:id/cancel  body: { reason }
router.patch('/slots/:id/outcome', advisorOnly, recordOutcome); // PATCH /api/advisors/office-hours/slots/:id/outcome  body: { outcome, privateNotes, studentSummary }

// ---- Advising student: book a meeting with my advisor ----
router.get('/available', advisingStudentOnly, listAvailableSlots);                // GET   /api/advisors/office-hours/available
router.post('/slots/:id/book', advisingStudentOnly, bookSlot);                    // POST  /api/advisors/office-hours/slots/:id/book  body: { topic, note }
router.get('/my-meetings', advisingStudentOnly, listMyMeetings);                  // GET   /api/advisors/office-hours/my-meetings?range=upcoming
router.patch('/slots/:id/cancel-booking', advisingStudentOnly, cancelMyBooking);  // PATCH /api/advisors/office-hours/slots/:id/cancel-booking  body: { reason }

// ---- Coordinator: advising overview for the current term ----
router.get('/overview', coordinatorOnly, getAdvisingOverview);                    // GET   /api/advisors/office-hours/overview
router.get('/overview/meetings', coordinatorOnly, getAdvisorMeetings);            // GET   /api/advisors/office-hours/overview/meetings?advisor=<email>

module.exports = router;
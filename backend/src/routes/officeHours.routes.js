const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { createSlots, listMySlots, cancelSlot } = require('../controllers/officeHours.controller');

// Owner: M3 | Sprint 3 extra feature: Advisor Office Hours & Meetings
// Mounted inside advisors.routes.js at /office-hours, so every path below starts with /api/advisors/office-hours

const advisorOnly = [protect, authorize('advisor')];

// ---- Advisor: my office hours ----
router.post('/slots', advisorOnly, createSlots);              // POST  /api/advisors/office-hours/slots
router.get('/slots/mine', advisorOnly, listMySlots);          // GET   /api/advisors/office-hours/slots/mine?range=upcoming
router.patch('/slots/:id/cancel', advisorOnly, cancelSlot);   // PATCH /api/advisors/office-hours/slots/:id/cancel  body: { reason }

module.exports = router;
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const {
  listAdvisors,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
} = require('../controllers/advisor.controller');
const {
  listAssignments,
  assignAdvisor,
  getAssignmentHistory,
  getMyAdvisor,
} = require('../controllers/advisorAssignment.controller');

// Owner: M3   |   Requirements: 11, 12, 14, 15
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Only a logged-in Coordinator may manage advisors (Reqs 11, 12, 14)
const coordinatorOnly = [protect, authorize('coordinator')];
// Only a logged-in advising student (Req 15)
const advisingStudentOnly = [protect, authorizeStudentType('advising')];

// ---- Sprint 3: Office hours & meetings (all routes are in officeHours.routes.js) ----
router.use('/office-hours', require('./officeHours.routes'));   // /api/advisors/office-hours/...

// ---- My advisor (Req 15) ----
router.get('/me', advisingStudentOnly, getMyAdvisor);                                  // GET /api/advisors/me

// ---- Advisor assignment (Req 14) ----
router.get('/assignments', coordinatorOnly, listAssignments);                          // GET /api/advisors/assignments
router.get('/assignments/:studentId/history', coordinatorOnly, getAssignmentHistory);  // GET /api/advisors/assignments/64-10009/history
router.put('/assignments/:studentId', coordinatorOnly, assignAdvisor);                 // PUT /api/advisors/assignments/64-10009  body: { advisorEmail }

// ---- Advisor management (Reqs 11, 12) ----
router.get('/', coordinatorOnly, listAdvisors);              // GET    /api/advisors  (?all=true includes removed)
router.get('/lookup', coordinatorOnly, lookupAdvisor);       // GET    /api/advisors/lookup?email=...
router.post('/', coordinatorOnly, addAdvisor);               // POST   /api/advisors        body: { email }
router.delete('/:email', coordinatorOnly, removeAdvisor);    // DELETE /api/advisors/:email

module.exports = router;
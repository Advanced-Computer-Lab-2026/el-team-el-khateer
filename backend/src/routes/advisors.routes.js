const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  listAdvisors,
  lookupAdvisor,
  addAdvisor,
  removeAdvisor,
} = require('../controllers/advisor.controller');

// Owner: M3   |   Requirements: 11, 12, 14, 15
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Only a logged-in Coordinator may manage advisors (Reqs 11, 12)
const coordinatorOnly = [protect, authorize('coordinator')];

// ---- Advisor management (Reqs 11, 12) ----
router.get('/', coordinatorOnly, listAdvisors);              // GET    /api/advisors
router.get('/lookup', coordinatorOnly, lookupAdvisor);       // GET    /api/advisors/lookup?email=...
router.post('/', coordinatorOnly, addAdvisor);               // POST   /api/advisors        body: { email }
router.delete('/:email', coordinatorOnly, removeAdvisor);    // DELETE /api/advisors/:email

module.exports = router;
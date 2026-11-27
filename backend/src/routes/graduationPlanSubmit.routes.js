const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { submitPlan } = require('../controllers/graduationPlanSubmit.controller');

// Owner: M3   |   Requirements: 107
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Req 107 - submit a finalized plan to the Coordinator. Only the creating advisor.
router.post('/:id', protect, authorize('advisor'), submitPlan);

module.exports = router;

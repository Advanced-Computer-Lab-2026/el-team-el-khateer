const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { getDetails, decide } = require('../controllers/slotChangeDecisions.controller');

// Owner: M7   |   Requirements: 46, 47, 48
// Do NOT edit app.js - this file is already mounted.
const staff = [protect, authorize('advisor', 'coordinator')];

router.get('/:id', staff, getDetails); // 46 details + 47 comparison of the current slot with alternatives
router.patch('/:id/decision', staff, decide); // 48 approve (exact replacement slot) or reject, optional note

module.exports = router;

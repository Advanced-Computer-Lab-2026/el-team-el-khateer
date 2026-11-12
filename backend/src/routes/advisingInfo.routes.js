const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { getAdvisingInfo } = require('../controllers/advisingInfo.controller');

// Owner: M4   |   Requirements: 59, 60, 73
// Do NOT edit app.js - this file is already mounted.
router.get('/:studentId', protect, authorize('advisor', 'coordinator', 'administrator'), getAdvisingInfo);

module.exports = router;
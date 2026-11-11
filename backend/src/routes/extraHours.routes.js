const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { requireBeforeDeadline } = require('../middleware/deadline');
const { getRequestOptions, createRequest } = require('../controllers/extraHours.controller');

// Owner: M2   |   Requirements: 83, 96
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Req 83 - the request form data (allowance, limit, courses with prices) and creating the request.
// Both stop working after the advising deadline of the term.
router.get(
  '/student/:studentId/options',
  protect,
  authorize('advisor'),
  requireBeforeDeadline('advisingDeadline'),
  getRequestOptions
);
router.post('/', protect, authorize('advisor'), requireBeforeDeadline('advisingDeadline'), createRequest);

module.exports = router;

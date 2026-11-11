const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listRequests, getRequest } = require('../controllers/extraHoursReview.controller');

// Owner: M2   |   Requirements: 84, 85, 86, 87
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Reqs 84-86: all extra-hours requests, searched by student ID and filtered by advisor, decision,
// settlement option and settlement status.
router.get('/', protect, authorize('coordinator'), listRequests);
// Req 84: the details of one request.
router.get('/:id', protect, authorize('coordinator'), getRequest);

module.exports = router;

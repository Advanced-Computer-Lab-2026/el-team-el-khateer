const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const { getRequestOptions, createRequest, listMyRequests } = require('../controllers/exitExams.controller');

// Owner: M3   |   Requirements: 108, 115
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Req 108 - the request page data (failed course, can request or why not, earlier requests) and the request.
// Only the student's own assigned advisor (checked in the controller).
router.get('/student/:studentId/options', protect, authorize('advisor'), getRequestOptions);
router.post('/', protect, authorize('advisor'), createRequest);

// Req 115 - the advising student sees the status and coordinator response of their own exit-exam requests.
router.get('/mine', protect, authorizeStudentType('advising'), listMyRequests);

module.exports = router;
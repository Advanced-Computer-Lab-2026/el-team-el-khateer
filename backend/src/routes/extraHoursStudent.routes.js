const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const { listMyRequests, getRequest } = require('../controllers/extraHoursStudent.controller');

// Owner: M3   |   Requirements: 88, 90, 92, 95, 97
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Reqs 88, 95: the advising student's own extra-hours requests, with status and decision history.
router.get('/mine', protect, authorizeStudentType('advising'), listMyRequests);

// Reqs 88, 95: one request (itemized cost + status and decision history).
// Allowed: the student it belongs to, their advisor, and the coordinator (checked in the controller).
router.get('/:id', protect, authorize('student', 'advisor', 'coordinator'), getRequest);

module.exports = router;
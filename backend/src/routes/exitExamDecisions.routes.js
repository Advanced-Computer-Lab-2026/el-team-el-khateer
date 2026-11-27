const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listRequests, decideRequest } = require('../controllers/exitExamDecisions.controller');

// Owner: M3   |   Requirements: 109
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Req 109 - the exit-exam requests to review (filtered by status) and the coordinator's decision with a note.
router.get('/', protect, authorize('coordinator'), listRequests);
router.patch('/:id/decision', protect, authorize('coordinator'), decideRequest);

module.exports = router;
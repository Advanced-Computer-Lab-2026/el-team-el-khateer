const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { createDraft, getStudentSchedule } = require('../controllers/advisingSchedules.controller');

// Owner: M8 | Req 62 - create an open draft schedule for an advising student
router.post('/', protect, authorize('advisor', 'coordinator'), createDraft);
router.get('/student/:studentId', protect, authorize('advisor', 'coordinator', 'administrator'), getStudentSchedule);

module.exports = router;
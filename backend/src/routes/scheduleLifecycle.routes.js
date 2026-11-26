const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/scheduleLifecycle.controller');

// Owner: M1   |   Requirements: 80, 81, 82
// Do NOT edit app.js - this file is already mounted at /api/schedule-lifecycle.
router.use(protect, authorize('advisor', 'coordinator'));

router.get('/:scheduleId', controller.getStatus);
router.post('/:scheduleId/ready', controller.markReady); // req 80
router.post('/:scheduleId/process', controller.processSchedule); // req 81
router.post('/:scheduleId/reopen', controller.reopenSchedule); // req 82

module.exports = router;

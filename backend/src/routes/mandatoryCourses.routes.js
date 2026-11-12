const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/mandatoryCourses.controller');

// Owner: M10   |   Requirements: 63
// Do NOT edit app.js - this file is already mounted at /api/mandatory-courses.
router.use(protect, authorize('advisor', 'coordinator'));

router.get('/:scheduleId', controller.getSelection); // req 63
router.put('/:scheduleId', controller.saveSelection); // req 63

module.exports = router;

const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/eligibleCourses.controller');

// Owner: M6   |   Requirements: 70
router.use(protect, authorize('advisor', 'coordinator'));

router.get('/:scheduleId', controller.getEligible); // req 70

module.exports = router;

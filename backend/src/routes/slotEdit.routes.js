const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/slotEdit.controller');

// Owner: M6   |   Requirements: 77, 78
router.use(protect, authorize('advisor', 'coordinator'));

router.patch('/:scheduleId/courses/:courseId', controller.changeSlot); // req 77

module.exports = router;

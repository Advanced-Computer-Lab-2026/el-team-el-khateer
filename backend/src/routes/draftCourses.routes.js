const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/draftCourses.controller');

// Owner: M5   |   Requirements: 71, 72, 74
router.use(protect, authorize('advisor', 'coordinator'));

router.get('/:scheduleId', controller.getDraft);
router.post('/:scheduleId/courses', controller.addCourse); // req 71
router.delete('/:scheduleId/courses/:courseId', controller.removeCourse); // req 72
router.put('/:scheduleId/save', controller.saveDraft); // req 74
module.exports = router;
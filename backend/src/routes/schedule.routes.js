const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const {
  viewMySchedule,
  viewSwappableSchedules,
  viewSchedule,
  downloadSchedule,
  printSchedule,
  getRegisteredCourses,
} = require('../controllers/schedule.controller');

// Owner: M9   |   Requirements: 31, 32, 33, 34, 49
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// A logged-in student (normal or advising) viewing their own schedule
const studentOnly = [protect, authorize('student')];
// Staff viewing a student's schedule (which schedules each role may see is checked in the controller)
const staffOnly = [protect, authorize('advisor', 'coordinator', 'administrator')];
// Only normal students belong to standard groups they can swap between
const normalStudentOnly = [protect, authorizeStudentType('normal')];

// ---- My schedule ----
router.get('/me', studentOnly, viewMySchedule);                 // GET /api/schedule/me
router.get('/me/courses', studentOnly, getRegisteredCourses);   // GET /api/schedule/me/courses
router.get('/me/swappable-groups', normalStudentOnly, viewSwappableSchedules); // GET /api/schedule/me/swappable-groups
router.get('/me/pdf', studentOnly, downloadSchedule);         // GET /api/schedule/me/pdf    (download)
router.get('/me/print', studentOnly, printSchedule);            // GET /api/schedule/me/print  (opens inline)

// ---- A student's schedule (staff) ----
router.get('/students/:studentId', staffOnly, viewSchedule);              // GET /api/schedule/students/64-10001
router.get('/students/:studentId/pdf', staffOnly, downloadSchedule);      // GET /api/schedule/students/64-10001/pdf
router.get('/students/:studentId/print', staffOnly, printSchedule);       // GET /api/schedule/students/64-10001/print

module.exports = router;

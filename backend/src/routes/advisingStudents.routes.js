
Advisingstudents.routes · JS
const express = require('express');
const router = express.Router();
 
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
 
const { listAdvisingStudents } = require('../controllers/advisingStudent.controller');
const { getStudentDetails } = require('../controllers/studentDetails.controller');
 
// Owner: M5 | Requirements: 50, 51, 52, 53
 
// GET /api/advising-students
// Reqs 50, 51, 52: List, search, and filter advising students.
router.get(
  '/',
  protect,
  authorize('advisor'),
  listAdvisingStudents
);
 
// GET /api/advising-students/:studentId
// Req 53: Any advisor can open an advising student's details.
router.get(
  '/:studentId',
  protect,
  authorize('advisor'),
  getStudentDetails
);
 
module.exports = router;

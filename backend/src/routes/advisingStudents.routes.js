const express = require('express');
const router = express.Router();

const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');

const {
  getStudentDetails,
} = require('../controllers/studentDetails.controller');

// Owner: M5 | Requirement: 53

// GET /api/advising-students/:studentId
// Any advisor can open an advising student's details.
router.get(
  '/:studentId',
  protect,
  authorize('advisor'),
  getStudentDetails
);

module.exports = router;
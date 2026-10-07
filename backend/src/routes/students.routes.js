const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listStudents } = require('../controllers/student.controller');

// Owner: M4 (6-8) + M5 (9)   |   Requirements: 6, 7, 8, 9
router.get('/', protect, authorize('advisor', 'coordinator', 'administrator'), listStudents);

module.exports = router;
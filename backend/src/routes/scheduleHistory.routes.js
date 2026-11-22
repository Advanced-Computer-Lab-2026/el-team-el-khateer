const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listHistory, listStudentHistory } = require('../controllers/scheduleHistory.controller');
const { exportHistory } = require('../controllers/scheduleHistoryExport.controller');

// Owner: M1 (123-125) + M6 (126 export)   |   Requirements: 123, 124, 125, 126
// Do NOT edit app.js - this file is already mounted.
const staff = [protect, authorize('coordinator', 'administrator')];

router.get('/', ...staff, listHistory); // 123: global history of all advising students
router.get('/export', ...staff, exportHistory); // 126 (M6): the same list as a CSV download
router.get('/student/:studentId', ...staff, listStudentHistory); // 123: one student's history

module.exports = router;

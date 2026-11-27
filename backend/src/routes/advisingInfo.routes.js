const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { getAdvisingInfo, getBachelorProject, setBachelorProject, getCreditHours } = require('../controllers/advisingInfo.controller');

// Owner: M4   |   Requirements: 59, 60, 73
// Do NOT edit app.js - this file is already mounted.
router.get('/:studentId', protect, authorize('advisor', 'coordinator', 'administrator'), getAdvisingInfo);

// Req 60: Advisor / Coordinator
router.get('/:studentId/bachelor-project', protect, authorize('advisor', 'coordinator'), getBachelorProject);
router.put('/:studentId/bachelor-project', protect, authorize('advisor', 'coordinator'), setBachelorProject);

// Req 73: Advisor / Coordinator
router.get('/schedule/:scheduleId/credit-hours', protect, authorize('advisor', 'coordinator'), getCreditHours);
module.exports = router;
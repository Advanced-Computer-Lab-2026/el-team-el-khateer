const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const {
  getMyPreferences,
  saveMyPreferences,
  getStudentPreferences,
} = require('../controllers/preferencesController');

// Owner: M8   |   Requirements: 57, 58
// Req 57 - advising students view and submit/update their own preferences
router.get('/me', protect, authorizeStudentType('advising'), getMyPreferences);
router.put('/me', protect, authorizeStudentType('advising'), saveMyPreferences);

// Req 58 - advisor or coordinator views an advising student's preferences
router.get('/student/:studentId', protect, authorize('advisor', 'coordinator'), getStudentPreferences);

module.exports = router;
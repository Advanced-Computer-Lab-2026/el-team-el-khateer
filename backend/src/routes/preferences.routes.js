const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorizeStudentType } = require('../middleware/roles');
const { getMyPreferences, saveMyPreferences } = require('../controllers/preferencesController');

// Owner: M8   |   Requirements: 57, 58
// Req 57 - advising students view and submit/update their own preferences
router.get('/me', protect, authorizeStudentType('advising'), getMyPreferences);
router.put('/me', protect, authorizeStudentType('advising'), saveMyPreferences);

// Req 58 (advisor/coordinator view) will be added in the next PR.

module.exports = router;
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorizeStudentType } = require('../middleware/roles');
const { requireBeforeDeadline } = require('../middleware/deadline');
const { parse } = require('../controllers/schedulePal.controller');

// Owner: M2   |   SchedulePal (Sprint 3 extra feature, builds on req 57)
// An advising student turns a sentence into proposed scheduling preferences. Saves nothing:
// the student reviews the proposal and saves it with PUT /api/preferences/me as usual.
router.post('/parse', protect, authorizeStudentType('advising'), requireBeforeDeadline('advisingDeadline'), parse);

module.exports = router;

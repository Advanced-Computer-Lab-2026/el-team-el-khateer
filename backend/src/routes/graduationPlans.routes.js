const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize, authorizeStudentType } = require('../middleware/roles');
const { getContext, createPlan, updatePlan, deletePlan, getMyPlan } = require('../controllers/graduationPlans.controller');

// Owner: M10   |   Requirements: 103, 104, 105, 106 (+ the student's own page, 114)
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Req 114 - the advising student's own accepted plan (nothing before acceptance).
router.get('/mine', protect, authorizeStudentType('advising'), getMyPlan);

// Req 103 - the builder's data for one of the advisor's own advising students.
router.get('/student/:studentId/context', protect, authorize('advisor'), getContext);

// Reqs 103, 106 - create a plan (a private draft); 104 - update it; 105 - delete it. Only the creating advisor,
// and only while it is still a draft (checked in the controller).
router.post('/', protect, authorize('advisor'), createPlan);
router.put('/:id', protect, authorize('advisor'), updatePlan);
router.delete('/:id', protect, authorize('advisor'), deletePlan);

module.exports = router;

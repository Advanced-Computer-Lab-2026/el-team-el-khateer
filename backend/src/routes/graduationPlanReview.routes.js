const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listPlans, getPlan, decidePlan } = require('../controllers/graduationPlanReview.controller');

// Owner: M4   |   Requirements: 110, 111, 112, 113
// Add your endpoints here. Do NOT edit app.js - this file is already mounted.

// Reqs 110-112 - the list (advisor: own plans and drafts; coordinator: all submitted plans) with filters and search.
router.get('/', protect, authorize('advisor', 'coordinator'), listPlans);
router.get('/:id', protect, authorize('advisor', 'coordinator'), getPlan);

// Req 113 - the coordinator accepts or rejects a submitted plan with a note.
router.patch('/:id/decision', protect, authorize('coordinator'), decidePlan);

module.exports = router;

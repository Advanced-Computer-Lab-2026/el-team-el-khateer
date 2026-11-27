const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { getPendingWork } = require('../controllers/dashboard.controller');

// Owner: M4   |   Requirements: 122 (already mounted in app.js)
// Read-only: the dashboard only reads the calculated status, it never changes it.
router.get('/pending-work', protect, authorize('coordinator', 'administrator'), getPendingWork);

module.exports = router;

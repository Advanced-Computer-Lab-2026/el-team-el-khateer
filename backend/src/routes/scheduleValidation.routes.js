const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/scheduleValidation.controller');

// Owner: M6   |   Requirements: 79
router.use(protect, authorize('advisor', 'coordinator'));

router.get('/:scheduleId', controller.getIssues); // req 79

module.exports = router;

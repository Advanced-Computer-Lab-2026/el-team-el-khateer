const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/slotChangeReview.controller');
const { parseReviewQuery } = require('../services/slotChangeReviewQuery');
const filters = parseReviewQuery(req.query);
// Owner: M5   |   Requirements: 43, 44, 45
router.use(protect, authorize('advisor', 'coordinator'));

router.get('/', controller.listRequests);

module.exports = router;
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const { listOfferings, getOffering, createOffering } = require('../controllers/offering.controller');

// Owner: M7   |   Requirements: 22, 23, 25, 26, 27
// Only the administrator manages offerings (22, 23, 25, 26, 27 are all Administrator requirements).
router.get('/', protect, authorize('administrator'), listOfferings);
router.post('/', protect, authorize('administrator'), createOffering);

router.get('/:id', protect, authorize('administrator'), getOffering);

module.exports = router;

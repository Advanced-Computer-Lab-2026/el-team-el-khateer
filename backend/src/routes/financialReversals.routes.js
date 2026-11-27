const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const c = require('../controllers/financialReversals.controller');

// Owner: M8   |   Requirements: 102
// Do NOT edit app.js - this file is already mounted.

// Refund a paid charge to the wallet (once), or cancel an unpaid deferred charge (no wallet credit).
// Step 1 (req 102): cancel an approved request with a required reason; its hours stop counting.
router.post('/:requestId/cancel-request', protect, authorize('coordinator', 'administrator'), c.cancelRequest);
router.post('/:requestId/refund', protect, authorize('coordinator', 'administrator'), c.refundPaidCharge);
router.post('/:requestId/cancel', protect, authorize('coordinator', 'administrator'), c.cancelDeferredCharge);
router.get('/:requestId/history', protect, authorize('coordinator', 'administrator'), c.getReversalHistory);

module.exports = router;
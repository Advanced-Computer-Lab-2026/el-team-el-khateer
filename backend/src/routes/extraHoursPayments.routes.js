const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorizeStudentType } = require('../middleware/roles');
const c = require('../controllers/extraHoursPayments.controller');
const receipts = require('../controllers/extraHoursReceipts.controller');

// Owner: M8   |   Requirements: 91, 93, 94
// Do NOT edit app.js - this file is already mounted at /api/extra-hours-payments.

router.post('/transactions/:id/gateway/complete', protect, authorizeStudentType('advising'), c.completeGatewayPayment);
router.get('/:requestId/receipt/view', protect, authorizeStudentType('advising'), receipts.viewReceipt);
router.get('/:requestId/receipt', protect, authorizeStudentType('advising'), receipts.downloadReceipt);
router.get('/:requestId', protect, authorizeStudentType('advising'), c.getPaymentInfo);
router.post('/:requestId/wallet', protect, authorizeStudentType('advising'), c.payWithWallet);
router.post('/:requestId/gateway', protect, authorizeStudentType('advising'), c.startGatewayPayment);
router.post('/:requestId/gateway/retry', protect, authorizeStudentType('advising'), c.retryGatewayPayment);

module.exports = router;
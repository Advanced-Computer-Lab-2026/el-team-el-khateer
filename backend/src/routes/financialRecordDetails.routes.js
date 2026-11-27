const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const PaymentTransaction = require('../models/PaymentTransaction');
const DeferredCharge = require('../models/DeferredCharge');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const { paymentToRecord, deferredToRecord, parseRecordId } = require('../services/financialRecords');
const { HttpError } = require('../middleware/errorHandler');

// Owner: M7   |   Requirements: 101
// Do NOT edit app.js - this file is already mounted.
router.get('/:id', protect, authorize('coordinator', 'administrator'), async (req, res, next) => {
  try {
    const parsed = parseRecordId(req.params.id);
    if (!parsed) throw new HttpError(400, 'Invalid financial record id');

    const record = parsed.kind === 'payment'
      ? await PaymentTransaction.findById(parsed.docId).populate('student', 'fullName studentId').lean()
      : await DeferredCharge.findById(parsed.docId).populate('student', 'fullName studentId').lean();

    if (!record) throw new HttpError(404, 'Financial record not found');

    const base = parsed.kind === 'payment' ? paymentToRecord(record) : deferredToRecord(record);
    // Req 102: what state the request itself is in, so the page offers Cancel request / Refund / Cancel charge.
    const request = await ExtraHoursRequest.findById(record.request)
      .select('status settlementStatus cancelledAt cancelledBy cancellationReason')
      .populate('cancelledBy', 'fullName')
      .lean();
    res.json({
      ...base,
      requestStatus: request ? request.status : null,
      requestSettlementStatus: request ? request.settlementStatus : null,
      cancellation: request && request.cancelledAt
        ? { at: request.cancelledAt, by: request.cancelledBy ? request.cancelledBy.fullName : null, reason: request.cancellationReason || null }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

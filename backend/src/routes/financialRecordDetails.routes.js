const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const PaymentTransaction = require('../models/PaymentTransaction');
const DeferredCharge = require('../models/DeferredCharge');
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

    res.json(parsed.kind === 'payment' ? paymentToRecord(record) : deferredToRecord(record));
  } catch (err) {
    next(err);
  }
});

module.exports = router;

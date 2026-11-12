const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest'); // M2
const PaymentTransaction = require('../models/PaymentTransaction'); // M8
const DeferredCharge = require('../models/DeferredCharge'); // M3
const { streamReceipt } = require('../services/receiptPdf');
const { HttpError } = require('../middleware/errorHandler');

// Owner: M8 | Req 94 - GET /api/extra-hours-payments/:requestId/receipt
// Paid request     -> payment receipt with the transaction reference.
// Deferred request -> deferral confirmation, labelled NOT PAID (never shown as a paid receipt).

const fmtDate = (d) => new Date(d).toISOString().slice(0, 10);

exports.downloadReceipt = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.requestId)) throw new HttpError(400, 'Invalid request id');
    const request = await ExtraHoursRequest.findOne({ _id: req.params.requestId, student: req.user._id })
      .populate('student', 'fullName studentId')
      .populate('term', 'season academicYear')
      .lean();
    if (!request) throw new HttpError(404, 'Extra-hours request not found');

    const term = request.term ? `${request.term.season} ${request.term.academicYear}` : '-';
    const base = {
      courses: request.courses,
      amount: request.amount,
      currency: request.currency,
      rows: [
        ['Student', `${request.student.fullName} (${request.student.studentId})`],
        ['Term', term],
        ['Extra hours', request.hours],
      ],
    };

    if (request.settlementStatus === 'paid') {
      const tx = await PaymentTransaction.findOne({ request: request._id, status: 'succeeded' }).lean();
      if (!tx) throw new HttpError(404, 'No successful payment found for this request');
      return streamReceipt(res, {
        ...base,
        fileName: `receipt-${tx.reference}.pdf`,
        title: 'Payment Receipt',
        statusLabel: 'PAID',
        notPaid: false,
        rows: [
          ...base.rows,
          ['Payment method', tx.method === 'wallet' ? 'Wallet' : 'Payment gateway (sandbox)'],
          ['Transaction reference', tx.reference],
          ['Paid on', fmtDate(tx.paidAt || tx.updatedAt)],
        ],
        note: 'Your extra credit hours are active.',
      });
    }

    if (request.settlementStatus === 'deferred') {
      const charge = await DeferredCharge.findOne({ request: request._id }).sort({ createdAt: -1 }).lean();
      return streamReceipt(res, {
        ...base,
        fileName: `deferral-${request._id}.pdf`,
        title: 'Deferral Confirmation',
        statusLabel: 'NOT PAID - DEFERRED TO NEXT INSTALLMENT',
        notPaid: true,
        rows: [
          ...base.rows,
          ['Added to', charge ? charge.installment : 'Next installment'],
          ['Confirmed on', charge ? fmtDate(charge.confirmedAt || charge.createdAt) : '-'],
        ],
        note: 'Nothing has been paid yet. This amount will be collected with your next university installment.',
      });
    }

    throw new HttpError(409, 'A receipt is available only after the request is paid or deferred');
  } catch (err) {
    next(err);
  }
};
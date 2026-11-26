const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest'); // M2
const PaymentTransaction = require('../models/PaymentTransaction'); // M8
const WalletTransaction = require('../models/WalletTransaction'); // M8 (Sprint 1)
const DeferredCharge = require('../models/DeferredCharge'); // M3
const AdvisingSchedule = require('../models/AdvisingSchedule'); // M8 (Sprint 2 foundation)
const eventBus = require('../services/eventBus'); // M2
const { HttpError } = require('../middleware/errorHandler');

// Owner: M8 | Req 102 - for an eligible CANCELLED request (request.status === 'cancelled'):
//  - refund:  a PAID charge goes back to the student's wallet, once only.
//  - cancel:  an unpaid DEFERRED charge is removed from the installment. The wallet is NOT credited.
// Both revoke the related extra hours (hours are active only while the request is paid or deferred)
// and the extra hours added to a schedule that has not been processed yet. The history is kept:
// the payment keeps refundedAt / refundTransaction, the charge keeps cancelledAt / cancelledBy / reason.

function checkId(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid request id');
}

async function loadCancelledRequest(requestId) {
  checkId(requestId);
  const request = await ExtraHoursRequest.findById(requestId).lean();
  if (!request) throw new HttpError(404, 'Extra-hours request not found');
  if (request.status !== 'cancelled') {
    throw new HttpError(409, 'Only a cancelled request can be refunded or have its deferred charge cancelled');
  }
  return request;
}

async function getBalance(studentId) {
  const last = await WalletTransaction.findOne({ student: studentId }).sort({ date: -1, _id: -1 }).lean();
  return last ? last.balanceAfter : 0;
}

// Extra hours that were added to a schedule and are not applied yet (the schedule is not processed).
async function revokeScheduleAdditions(request) {
  const result = await AdvisingSchedule.updateMany(
    { student: request.student, term: request.term, status: { $ne: 'processed' } },
    { $set: { 'courses.$[c].extraHours': 0 } },
    { arrayFilters: [{ 'c.extraHours': { $gt: 0 } }] }
  );
  return result.modifiedCount || 0;
}

// POST /api/financial-reversals/:requestId/refund
exports.refundPaidCharge = async (req, res, next) => {
  try {
    const request = await loadCancelledRequest(req.params.requestId);
    if (request.settlementStatus === 'refunded') throw new HttpError(409, 'This charge has already been refunded');
    if (request.settlementStatus !== 'paid') throw new HttpError(409, 'Only a paid charge can be refunded');

    const payment = await PaymentTransaction.findOne({ request: request._id, status: 'succeeded' }).lean();
    if (!payment) throw new HttpError(404, 'No successful payment found for this request');

    // 1) Claim the refund. Only one call can set refundedAt, so a double click never refunds twice.
    const claimed = await PaymentTransaction.findOneAndUpdate(
      { _id: payment._id, status: 'succeeded', refundedAt: null },
      { $set: { refundedAt: new Date() } },
      { new: true }
    );
    if (!claimed) throw new HttpError(409, 'This charge has already been refunded');

    let credit;
    try {
      // 2) The request is no longer paid, so its hours stop being active.
      const updated = await ExtraHoursRequest.findOneAndUpdate(
        { _id: request._id, status: 'cancelled', settlementStatus: 'paid' },
        { $set: { settlementStatus: 'refunded' } },
        { new: true }
      );
      if (!updated) throw new HttpError(409, 'This request changed in the meantime. Reload and try again.');

      // 3) Money back to the wallet: a refund row with the new balance.
      const balance = await getBalance(request.student);
      credit = await WalletTransaction.create({
        student: request.student,
        type: 'refund',
        amount: payment.amount,
        relatedTo: payment.reference,
        balanceAfter: balance + payment.amount,
      });
      await PaymentTransaction.updateOne({ _id: payment._id }, { $set: { refundTransaction: credit._id } });
    } catch (err) {
      // Undo the claim so the refund can be tried again.
      await PaymentTransaction.updateOne({ _id: payment._id }, { $unset: { refundedAt: 1 } });
      await ExtraHoursRequest.updateOne(
        { _id: request._id, settlementStatus: 'refunded' },
        { $set: { settlementStatus: 'paid' } }
      );
      throw err;
    }

    const revokedSchedules = await revokeScheduleAdditions(request);
    eventBus.emit('extrahours.refunded', { requestId: String(request._id), studentId: String(request.student) });

    res.json({
      requestId: request._id,
      settlementStatus: 'refunded',
      refunded: { amount: payment.amount, currency: payment.currency, reference: payment.reference },
      walletBalance: credit.balanceAfter,
      schedulesUpdated: revokedSchedules,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/financial-reversals/:requestId/cancel   body: { reason? }
exports.cancelDeferredCharge = async (req, res, next) => {
  try {
    const request = await loadCancelledRequest(req.params.requestId);
    if (request.settlementStatus === 'cancelled') throw new HttpError(409, 'This charge has already been cancelled');
    if (request.settlementStatus !== 'deferred') {
      throw new HttpError(409, 'Only an unpaid deferred charge can be cancelled. A paid charge is refunded instead.');
    }

    const reason = req.body && typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';

    // 1) Claim the cancellation. The charge is kept, with its status and who cancelled it.
    const charge = await DeferredCharge.findOneAndUpdate(
      { request: request._id, status: 'outstanding' },
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: req.user._id, cancellationReason: reason } },
      { new: true }
    );
    if (!charge) throw new HttpError(409, 'There is no outstanding deferred charge for this request');

    // 2) The hours stop being active. Nothing is credited to the wallet: nothing was ever paid.
    const updated = await ExtraHoursRequest.findOneAndUpdate(
      { _id: request._id, status: 'cancelled', settlementStatus: 'deferred' },
      { $set: { settlementStatus: 'cancelled' } },
      { new: true }
    );
    if (!updated) {
      await DeferredCharge.updateOne(
        { _id: charge._id },
        { $set: { status: 'outstanding' }, $unset: { cancelledAt: 1, cancelledBy: 1, cancellationReason: 1 } }
      );
      throw new HttpError(409, 'This request changed in the meantime. Reload and try again.');
    }

    const revokedSchedules = await revokeScheduleAdditions(request);
    res.json({
      requestId: request._id,
      settlementStatus: 'cancelled',
      cancelled: { amount: charge.amount, currency: charge.currency, installment: charge.installment },
      schedulesUpdated: revokedSchedules,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/financial-reversals/:requestId/history   the reversals of one request, oldest first
exports.getReversalHistory = async (req, res, next) => {
  try {
    checkId(req.params.requestId);
    const [payments, charges] = await Promise.all([
      PaymentTransaction.find({ request: req.params.requestId, refundedAt: { $ne: null } }).lean(),
      DeferredCharge.find({ request: req.params.requestId, status: 'cancelled' }).populate('cancelledBy', 'fullName').lean(),
    ]);
    const history = [
      ...payments.map((p) => ({
        type: 'refund',
        at: p.refundedAt,
        amount: p.amount,
        currency: p.currency,
        reference: p.reference,
      })),
      ...charges.map((c) => ({
        type: 'cancellation',
        at: c.cancelledAt,
        amount: c.amount,
        currency: c.currency,
        installment: c.installment,
        by: c.cancelledBy ? c.cancelledBy.fullName : null,
        reason: c.cancellationReason || null,
      })),
    ].sort((a, b) => new Date(a.at) - new Date(b.at));
    res.json({ history });
  } catch (err) {
    next(err);
  }
};
const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest'); // M2
const PaymentTransaction = require('../models/PaymentTransaction'); // M8
const wallet = require('../services/walletService'); // atomic balance (reqs 91, 102)
const gateway = require('../services/paymentGateway');
const eventBus = require('../services/eventBus'); // M2
const { HttpError } = require('../middleware/errorHandler');

// Owner: M8 | Reqs 91, 93 - pay an approved extra-hours request by wallet or sandbox gateway,
// and retry a failed or cancelled gateway payment.
// The hours only become active (settlementStatus 'paid') after a payment succeeds.

// Why a request cannot be paid right now, or null when it can.
function payableProblem(request) {
  if (request.status !== 'approved') return 'Only an approved request can be paid';
  if (request.settlementStatus !== 'unpaid') return 'This request is already settled';
  if (request.settlementOption !== 'pay_now') return 'Choose "Pay now" first';
  return null;
}

async function loadMyRequest(requestId, studentId) {
  if (!mongoose.isValidObjectId(requestId)) throw new HttpError(400, 'Invalid request id');
  const request = await ExtraHoursRequest.findOne({ _id: requestId, student: studentId })
    .populate('term', 'season academicYear')
    .lean();
  if (!request) throw new HttpError(404, 'Extra-hours request not found');
  return request;
}

async function loadPayable(requestId, studentId) {
  const request = await loadMyRequest(requestId, studentId);
  const problem = payableProblem(request);
  if (problem) throw new HttpError(409, problem);
  return request;
}

const getBalance = (studentId) => wallet.getBalance(studentId);

async function nextAttempt(requestId) {
  return (await PaymentTransaction.countDocuments({ request: requestId })) + 1;
}

const toView = (t) => ({
  _id: t._id,
  method: t.method,
  amount: t.amount,
  currency: t.currency,
  status: t.status,
  reference: t.reference,
  attempt: t.attempt,
  retryOf: t.retryOf || null,
  failureReason: t.failureReason || null,
  paidAt: t.paidAt || null,
  createdAt: t.createdAt,
});

// Success path shared by wallet and gateway. Order matters:
//  1) the attempt becomes 'succeeded' (the unique index allows only one per request),
//  2) the request becomes 'paid' with one atomic update, so the hours are active only now.
async function completePayment(tx) {
  let paid;
  try {
    paid = await PaymentTransaction.findOneAndUpdate(
      { _id: tx._id, status: 'pending' },
      { $set: { status: 'succeeded', paidAt: new Date() } },
      { new: true }
    );
  } catch (err) {
    if (err.code === 11000) return { ok: false, reason: 'This request has already been paid' };
    throw err;
  }
  if (!paid) return { ok: false, reason: 'This payment attempt is already closed' };

  const updated = await ExtraHoursRequest.findOneAndUpdate(
    {
      _id: tx.request,
      student: tx.student,
      status: 'approved',
      settlementStatus: 'unpaid',
      settlementOption: 'pay_now',
    },
    { $set: { settlementStatus: 'paid', settledAt: new Date() } },
    { new: true }
  );
  if (!updated) {
    await PaymentTransaction.updateOne(
      { _id: tx._id },
      { $set: { status: 'failed', failureReason: 'The request changed during payment' }, $unset: { paidAt: 1 } }
    );
    return { ok: false, reason: 'This request changed in the meantime. Reload and try again.' };
  }

  eventBus.emit('extrahours.paid', {
    requestId: String(updated._id),
    studentId: String(tx.student),
    transactionId: String(tx._id),
  });
  return { ok: true, transaction: paid, request: updated };
}

// Failed / cancelled attempt: only the attempt changes, the request stays unpaid so the student can retry.
async function closeAttempt(tx, status, reason) {
  const closed = await PaymentTransaction.findOneAndUpdate(
    { _id: tx._id, status: 'pending' },
    { $set: { status, failureReason: reason } },
    { new: true }
  );
  if (closed && status === 'failed') {
    eventBus.emit('extrahours.payment_failed', { requestId: String(tx.request), studentId: String(tx.student) });
  }
  return closed;
}

// Opens a pending sandbox gateway attempt. retryOf links it to the failed / cancelled one (req 93).
async function openGatewayAttempt(request, studentId, retryOf) {
  // An older unfinished session is cancelled, so only one attempt is open at a time.
  await PaymentTransaction.updateMany(
    { request: request._id, method: 'gateway', status: 'pending' },
    { $set: { status: 'cancelled', failureReason: 'Replaced by a new session' } }
  );
  const reference = PaymentTransaction.newReference();
  const session = gateway.createSession({ reference, amount: request.amount, currency: request.currency });
  const tx = await PaymentTransaction.create({
    student: studentId,
    request: request._id,
    method: 'gateway',
    amount: request.amount,
    currency: request.currency,
    reference,
    gatewaySessionId: session.sessionId,
    attempt: await nextAttempt(request._id),
    ...(retryOf ? { retryOf } : {}),
  });
  return { transaction: toView(tx), session };
}

// GET /api/extra-hours-payments/:requestId   what the pay page shows
exports.getPaymentInfo = async (req, res, next) => {
  try {
    const request = await loadMyRequest(req.params.requestId, req.user._id);
    const attempts = await PaymentTransaction.find({ request: request._id }).sort({ createdAt: -1 }).lean();
    const problem = payableProblem(request);
    res.json({
      request: {
        _id: request._id,
        hours: request.hours,
        total: request.amount,
        currency: request.currency,
        term: request.term || null,
        status: request.status,
        settlementStatus: request.settlementStatus,
      },
      walletBalance: await getBalance(req.user._id),
      payable: !problem,
      reason: problem,
      attempts: attempts.map(toView),
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/extra-hours-payments/:requestId/wallet
// The debit is ONE atomic update ({ balance >= amount } + $inc), so two payments at the same moment cannot
// overdraw the wallet. If the request turns out to be no longer payable (paid, deferred, cancelled or
// changed at the same moment), the debit is given back and the attempt is closed.
exports.payWithWallet = async (req, res, next) => {
  try {
    const request = await loadPayable(req.params.requestId, req.user._id);

    const reference = PaymentTransaction.newReference();
    const debit = await wallet.debit(req.user._id, request.amount, reference);
    if (!debit) {
      const balance = await getBalance(req.user._id);
      throw new HttpError(400, `Your wallet balance (${balance}) is not enough for ${request.amount} ${request.currency}`);
    }

    let tx;
    try {
      tx = await PaymentTransaction.create({
        student: req.user._id,
        request: request._id,
        method: 'wallet',
        amount: request.amount,
        currency: request.currency,
        reference,
        attempt: await nextAttempt(request._id),
        walletTransaction: debit._id,
      });
    } catch (err) {
      await wallet.credit(req.user._id, request.amount, reference);
      throw err;
    }

    const result = await completePayment(tx);
    if (!result.ok) {
      // Give the money back (a refund row with the new balance) and close the attempt.
      await PaymentTransaction.updateOne(
        { _id: tx._id, status: 'pending' },
        { $set: { status: 'failed', failureReason: result.reason } }
      );
      await wallet.credit(req.user._id, request.amount, reference);
      throw new HttpError(409, result.reason);
    }
    res.status(201).json({ transaction: toView(result.transaction), walletBalance: await getBalance(req.user._id) });
  } catch (err) {
    next(err);
  }
};

// POST /api/extra-hours-payments/:requestId/gateway   opens a sandbox gateway session (a pending attempt)
exports.startGatewayPayment = async (req, res, next) => {
  try {
    const request = await loadPayable(req.params.requestId, req.user._id);
    res.status(201).json(await openGatewayAttempt(request, req.user._id));
  } catch (err) {
    next(err);
  }
};

// POST /api/extra-hours-payments/:requestId/gateway/retry   (req 93)
// Only after the latest gateway attempt failed or was cancelled, and only while the request is still unpaid.
exports.retryGatewayPayment = async (req, res, next) => {
  try {
    const request = await loadPayable(req.params.requestId, req.user._id);
    const last = await PaymentTransaction.findOne({ request: request._id, method: 'gateway' }).sort({ createdAt: -1 });
    if (!last || !['failed', 'cancelled'].includes(last.status)) {
      throw new HttpError(409, 'There is no failed or cancelled gateway payment to retry');
    }
    res.status(201).json(await openGatewayAttempt(request, req.user._id, last._id));
  } catch (err) {
    next(err);
  }
};

// POST /api/extra-hours-payments/transactions/:id/gateway/complete   body: { outcome: 'success'|'failure'|'cancel' }
// The sandbox gateway's answer. Only the outcome is read, never any card details.
exports.completeGatewayPayment = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid transaction id');
    const status = gateway.interpretOutcome(req.body && req.body.outcome);
    if (!status) throw new HttpError(400, "outcome must be 'success', 'failure' or 'cancel'");

    const tx = await PaymentTransaction.findOne({ _id: req.params.id, student: req.user._id, method: 'gateway' });
    if (!tx) throw new HttpError(404, 'Payment not found');
    if (tx.status !== 'pending') throw new HttpError(409, 'This payment is already closed');

    if (status === 'succeeded') {
      const result = await completePayment(tx);
      if (!result.ok) throw new HttpError(409, result.reason);
      return res.json({ transaction: toView(result.transaction) });
    }
    const closed = await closeAttempt(
      tx,
      status,
      status === 'failed' ? 'Declined by the sandbox gateway' : 'Cancelled by the student'
    );
    if (!closed) throw new HttpError(409, 'This payment is already closed');
    res.json({ transaction: toView(closed) });
  } catch (err) {
    next(err);
  }
};
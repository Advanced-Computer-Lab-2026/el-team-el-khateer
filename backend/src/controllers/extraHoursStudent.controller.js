// Owner: M3 (Jolie) | Requirement 88: an advising student views a Coordinator-approved extra-hours request
// with its courses, credit hours, price per hour, subtotals and total cost.
// Requirement 95: the student, their advisor and the coordinator view the status and decision history of a request.
const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest'); // M2's model
const PaymentTransaction = require('../models/PaymentTransaction'); // M8's model (payment attempts)
const DeferredCharge = require('../models/DeferredCharge'); // my model (next installment)
const User = require('../models/User');
const eventBus = require('../services/eventBus'); // M2's event bus (notifications)
const { HttpError } = require('../middleware/errorHandler');

const POPULATE = [
  { path: 'student', select: 'fullName studentId advisor' },
  { path: 'advisor', select: 'fullName email' },
  { path: 'decidedBy', select: 'fullName email' },
  { path: 'cancelledBy', select: 'fullName' },
  { path: 'term', select: 'season academicYear' },
];

const sameId = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);

// Req 95 uses these exact words. M2 stores short values (status + settlementStatus) and
// failed / cancelled payment attempts live in M8's PaymentTransaction, so we translate here.
function statusLabel(request, lastPayment) {
  if (request.status === 'pending') return 'Pending Coordinator Decision';
  if (request.status === 'rejected') return 'Rejected';
  if (request.status === 'withdrawn') return 'Withdrawn';
  if (request.status === 'cancelled') return request.settlementStatus === 'refunded' ? 'Refunded' : 'Cancelled';
  switch (request.settlementStatus) {
    case 'paid':
      return 'Paid';
    case 'deferred':
      return 'Deferred to Next Installment';
    case 'refunded':
      return 'Refunded';
    case 'cancelled':
      return 'Cancelled';
    case 'unpaid':
      if (lastPayment && lastPayment.status === 'failed') return 'Failed';
      if (lastPayment && lastPayment.status === 'cancelled') return 'Cancelled';
      return 'Awaiting Payment Choice';
    default:
      return request.status === 'cancelled' ? 'Cancelled' : 'Approved';
  }
}

// Req 95: the decision history, built from data that already exists (no extra model).
function buildHistory(request, payments, charges) {
  const events = [
    {
      at: request.createdAt,
      action: 'Requested',
      by: request.advisor ? request.advisor.fullName : null,
      detail: `${request.hours} extra hour(s), ${request.currency} ${request.amount}`,
    },
  ];
  if (request.decidedAt) {
    events.push({
      at: request.decidedAt,
      action: request.status === 'rejected' ? 'Rejected' : 'Approved',
      by: request.decidedBy ? request.decidedBy.fullName : null,
      detail: request.decisionNote || null,
    });
  }
  if (request.withdrawnAt) {
    events.push({ at: request.withdrawnAt, action: 'Withdrawn', by: request.advisor ? request.advisor.fullName : null, detail: 'Withdrawn by the advisor before a decision' });
  }
  if (request.cancelledAt) {
    events.push({
      at: request.cancelledAt,
      action: 'Cancelled',
      by: request.cancelledBy ? request.cancelledBy.fullName : null,
      detail: request.cancellationReason || null,
    });
  }
  for (const p of payments) {
    const method = p.method === 'wallet' ? 'Wallet' : 'Payment gateway';
    if (p.status === 'succeeded') {
      events.push({ at: p.paidAt || p.updatedAt, action: 'Paid', by: null, detail: `${method}, reference ${p.reference}` });
    } else if (p.status === 'failed') {
      events.push({ at: p.updatedAt, action: 'Payment failed', by: null, detail: p.failureReason || method });
    } else if (p.status === 'cancelled') {
      events.push({ at: p.updatedAt, action: 'Payment cancelled', by: null, detail: method });
    }
    if (p.refundedAt) {
      events.push({ at: p.refundedAt, action: 'Refunded', by: null, detail: `${p.currency} ${p.amount} returned to the wallet` });
    }
  }
  for (const c of charges) {
    events.push({ at: c.confirmedAt, action: 'Deferred to Next Installment', by: null, detail: `${c.installment}, ${c.currency} ${c.amount}` });
    if (c.cancelledAt) {
      events.push({ at: c.cancelledAt, action: 'Deferred charge cancelled', by: null, detail: c.cancellationReason || null });
    }
  }
  return events.sort((a, b) => new Date(a.at) - new Date(b.at)); // oldest first
}

// What the pages need, and nothing else (e.g. no eligibility internals).
function toView(request, payments = [], charges = []) {
  const lastPayment = payments[payments.length - 1]; // payments are sorted oldest first
  return {
    _id: request._id,
    student: request.student ? { fullName: request.student.fullName, studentId: request.student.studentId } : null,
    advisor: request.advisor ? { fullName: request.advisor.fullName, email: request.advisor.email } : null,
    term: request.term || null,
    // Req 88: courses, credit hours, price per hour and subtotal of each course.
    courses: request.courses.map((c) => ({
      code: c.code,
      name: c.name,
      creditHours: c.creditHours,
      hours: c.hours,
      repeated: c.repeated,
      pricePerHour: c.pricePerHour,
      subtotal: c.amount,
    })),
    hours: request.hours,
    total: request.amount, // req 88: total cost
    currency: request.currency,
    reason: request.reason,
    status: request.status,
    settlementOption: request.settlementOption,
    settlementStatus: request.settlementStatus,
    statusLabel: statusLabel(request, lastPayment), // req 95
    nextInstallment: nextInstallmentLabel(request.term), // req 92: shown before confirming
    history: buildHistory(request, payments, charges), // req 95
    createdAt: request.createdAt,
    withdrawable: request.status === 'pending', // req 96 (only the requesting advisor may, checked on the server)
  };
}

// Loads the payment attempts and deferred charges of several requests in two queries.
async function loadSettlement(requestIds) {
  const [payments, charges] = await Promise.all([
    PaymentTransaction.find({ request: { $in: requestIds } }).sort({ createdAt: 1 }).lean(),
    DeferredCharge.find({ request: { $in: requestIds } }).sort({ createdAt: 1 }).lean(),
  ]);
  const byRequest = (list) => (id) => list.filter((item) => sameId(item.request, id));
  return { paymentsOf: byRequest(payments), chargesOf: byRequest(charges) };
}

// Req 95: who may see a request: the student it belongs to, the advisor who requested it or the
// student's current advisor, and any coordinator.
function canView(user, request) {
  if (user.role === 'coordinator') return true;
  if (user.role === 'student') return sameId(request.student && request.student._id, user._id);
  if (user.role === 'advisor') {
    return sameId(request.advisor && request.advisor._id, user._id) || sameId(request.student && request.student.advisor, user._id);
  }
  return false;
}

// GET /api/extra-hours-student/mine   (advising student: my requests, newest first)
exports.listMyRequests = async (req, res, next) => {
  try {
    const requests = await ExtraHoursRequest.find({ student: req.user._id })
      .sort({ createdAt: -1 })
      .populate(POPULATE)
      .lean();
    const { paymentsOf, chargesOf } = await loadSettlement(requests.map((r) => r._id));
    res.json({ requests: requests.map((r) => toView(r, paymentsOf(r._id), chargesOf(r._id))) });
  } catch (err) {
    next(err);
  }
};

// GET /api/extra-hours-student/advisor/mine   (req 95 / 96: the requests I made as an advisor, newest first,
// with status and decision history; each one says whether it can still be withdrawn)
exports.listAdvisorRequests = async (req, res, next) => {
  try {
    const requests = await ExtraHoursRequest.find({ advisor: req.user._id })
      .sort({ createdAt: -1 })
      .populate(POPULATE)
      .lean();
    const { paymentsOf, chargesOf } = await loadSettlement(requests.map((r) => r._id));
    res.json({ requests: requests.map((r) => toView(r, paymentsOf(r._id), chargesOf(r._id))) });
  } catch (err) {
    next(err);
  }
};

// GET /api/extra-hours-student/:id   (one request: itemized cost + status and history)
exports.getRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');
    const request = await ExtraHoursRequest.findById(req.params.id).populate(POPULATE).lean();
    if (!request) throw new HttpError(404, 'Extra-hours request not found');
    if (!canView(req.user, request)) throw new HttpError(403, 'You are not allowed to view this request');

    const { paymentsOf, chargesOf } = await loadSettlement([request._id]);
    res.json({ request: toView(request, paymentsOf(request._id), chargesOf(request._id)) });
  } catch (err) {
    next(err);
  }
};


// GET /api/extra-hours-student/student/:studentId   (req 95: the student's current advisor or a coordinator,
// e.g. on the Student Details page). Same data as /mine, for one student.
exports.listStudentRequests = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.studentId)) throw new HttpError(400, 'Invalid student id');
    const student = await User.findById(req.params.studentId).select('role advisor').lean();
    if (!student || student.role !== 'student') throw new HttpError(404, 'Student not found');

    const isCoordinator = req.user.role === 'coordinator';
    const isTheirAdvisor = req.user.role === 'advisor' && sameId(student.advisor, req.user._id);
    if (!isCoordinator && !isTheirAdvisor) {
      throw new HttpError(403, "You are not allowed to view this student's extra-hours requests");
    }

    const requests = await ExtraHoursRequest.find({ student: student._id })
      .sort({ createdAt: -1 })
      .populate(POPULATE)
      .lean();
    const { paymentsOf, chargesOf } = await loadSettlement(requests.map((r) => r._id));
    res.json({ requests: requests.map((r) => toView(r, paymentsOf(r._id), chargesOf(r._id))) });
  } catch (err) {
    next(err);
  }
};


// PATCH /api/extra-hours-student/:id/settlement-option   body: { option: 'pay_now' | 'defer' }   (req 90)
// The advising student chooses how to settle an approved request. Choosing does NOT confirm anything:
// settlementStatus stays 'unpaid' ("Awaiting Payment Choice") until the payment succeeds (M8, req 91)
// or the student confirms the next installment (req 92). The choice can be changed while still unpaid.
exports.chooseSettlementOption = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');
    const option = req.body ? req.body.option : undefined;
    if (!ExtraHoursRequest.SETTLEMENT_OPTIONS.includes(option)) {
      throw new HttpError(400, "Please choose 'pay_now' or 'defer'");
    }

    // One atomic update: only my own request, and only while it is approved and still unpaid.
    const updated = await ExtraHoursRequest.findOneAndUpdate(
      { _id: req.params.id, student: req.user._id, status: 'approved', settlementStatus: 'unpaid' },
      { $set: { settlementOption: option } },
      { new: true }
    )
      .populate(POPULATE)
      .lean();

    if (!updated) {
      // Nothing changed: explain why.
      const existing = await ExtraHoursRequest.findOne({ _id: req.params.id, student: req.user._id })
        .select('status')
        .lean();
      if (!existing) throw new HttpError(404, 'Extra-hours request not found');
      if (existing.status !== 'approved') throw new HttpError(409, 'Only an approved request can be settled');
      throw new HttpError(409, 'This request is already settled');
    }

    const { paymentsOf, chargesOf } = await loadSettlement([updated._id]);
    res.json({ request: toView(updated, paymentsOf(updated._id), chargesOf(updated._id)) });
  } catch (err) {
    next(err);
  }
};


// Req 92: the "next university installment" a deferred amount is added to, as a readable label.
// Winter -> Spring of the same academic year; Spring or Summer -> Winter of the next academic year.
function nextInstallmentLabel(term) {
  if (!term || !term.academicYear) return 'Next installment';
  if (term.season === 'Winter') return `Spring ${term.academicYear} installment`;
  const [from, to] = String(term.academicYear).split('-').map(Number);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 'Next installment';
  return `Winter ${from + 1}-${to + 1} installment`;
}

// POST /api/extra-hours-student/:id/defer   (req 92)
// The advising student confirms that the approved amount is added to the next university installment.
// Creates an OUTSTANDING DeferredCharge and sets the request to 'deferred', which activates the hours
// (M2's hoursActive = paid or deferred). Nothing is charged to the wallet or the gateway: M8's payment
// only accepts 'unpaid' requests, so a deferred request can no longer be paid.
exports.confirmDeferral = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');

    const request = await ExtraHoursRequest.findOne({ _id: req.params.id, student: req.user._id })
      .populate('term', 'season academicYear')
      .lean();
    if (!request) throw new HttpError(404, 'Extra-hours request not found');
    if (request.status !== 'approved') throw new HttpError(409, 'Only an approved request can be settled');
    if (request.settlementStatus !== 'unpaid') throw new HttpError(409, 'This request is already settled');
    if (request.settlementOption !== 'defer') {
      throw new HttpError(409, 'Choose "Add to my next installment" first');
    }

    // 1) Create the outstanding deferred charge. The unique index (one outstanding charge per request)
    //    makes a double click fail here, so the amount can never be added twice.
    let charge;
    try {
      charge = await DeferredCharge.create({
        student: req.user._id,
        request: request._id,
        amount: request.amount,
        currency: request.currency,
        installment: nextInstallmentLabel(request.term),
      });
    } catch (err) {
      if (err.code === 11000) throw new HttpError(409, 'This amount is already added to your next installment');
      throw err;
    }

    // 2) Mark the request as deferred in one atomic step, only if it is still approved + unpaid + defer.
    const updated = await ExtraHoursRequest.findOneAndUpdate(
      {
        _id: request._id,
        student: req.user._id,
        status: 'approved',
        settlementStatus: 'unpaid',
        settlementOption: 'defer',
      },
      { $set: { settlementStatus: 'deferred', settledAt: new Date() } },
      { new: true }
    )
      .populate(POPULATE)
      .lean();

    if (!updated) {
      // The request changed in the meantime (e.g. paid at the same moment): undo the charge.
      await DeferredCharge.deleteOne({ _id: charge._id });
      throw new HttpError(409, 'This request changed in the meantime. Reload and try again.');
    }

    // M2's notification listener tells the student (docs/EVENTS.md).
    eventBus.emit('extrahours.deferred', {
      requestId: String(updated._id),
      studentId: String(req.user._id),
      chargeId: String(charge._id),
    });

    const { paymentsOf, chargesOf } = await loadSettlement([updated._id]);
    res.json({ request: toView(updated, paymentsOf(updated._id), chargesOf(updated._id)) });
  } catch (err) {
    next(err);
  }
};


// Req 97: readable statuses for each record.
const PAYMENT_STATUS_LABELS = { pending: 'Pending', succeeded: 'Paid', failed: 'Failed', cancelled: 'Cancelled' };
const CHARGE_STATUS_LABELS = { outstanding: 'Outstanding', cancelled: 'Cancelled' };

// Req 97: which request a record belongs to, e.g. "Winter 2026-2027" + "CSEN 911 (1h)".
function requestSummary(request) {
  if (!request) return null;
  return {
    _id: request._id,
    term: request.term ? `${request.term.season} ${request.term.academicYear}` : null,
    courses: (request.courses || []).map((c) => `${c.code} (${c.hours}h)`).join(', '),
  };
}

// GET /api/extra-hours-student/mine/settlements   (req 97)
// The advising student's payment attempts (M8's PaymentTransaction) and deferred charges (DeferredCharge),
// newest first, each with its settlement option and status.
exports.listMySettlements = async (req, res, next) => {
  try {
    const withRequest = {
      path: 'request',
      select: 'term courses',
      populate: { path: 'term', select: 'season academicYear' },
    };
    const [payments, charges] = await Promise.all([
      PaymentTransaction.find({ student: req.user._id }).populate(withRequest).lean(),
      DeferredCharge.find({ student: req.user._id }).populate(withRequest).lean(),
    ]);

    const records = [
      ...payments.map((p) => ({
        _id: p._id,
        type: 'payment',
        date: p.paidAt || p.createdAt,
        request: requestSummary(p.request),
        settlementOption: 'Pay now',
        method: p.method === 'wallet' ? 'Wallet' : 'Payment gateway',
        amount: p.amount,
        currency: p.currency,
        status: p.refundedAt ? 'Refunded' : PAYMENT_STATUS_LABELS[p.status] || p.status,
        details:
          [p.reference && `Reference ${p.reference}`, p.attempt > 1 && `Attempt ${p.attempt}`, p.failureReason]
            .filter(Boolean)
            .join(' · ') || null,
      })),
      ...charges.map((c) => ({
        _id: c._id,
        type: 'deferred',
        date: c.confirmedAt || c.createdAt,
        request: requestSummary(c.request),
        settlementOption: 'Next installment',
        method: null,
        amount: c.amount,
        currency: c.currency,
        status: CHARGE_STATUS_LABELS[c.status] || c.status,
        details: [c.installment, c.cancellationReason && `Cancelled: ${c.cancellationReason}`].filter(Boolean).join(' · '),
      })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date)); // newest first

    res.json({ records });
  } catch (err) {
    next(err);
  }
};
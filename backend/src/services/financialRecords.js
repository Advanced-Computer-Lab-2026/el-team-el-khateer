// Extra-hours financial records (reqs 98-102, 127). Owner: M4.
// A record is either one payment attempt (PaymentTransaction, M8) or one deferred charge
// (DeferredCharge, M3). Both are turned into the same shape, so the list, search, filters, details
// and the CSV export all work on one structure.
const PaymentTransaction = require('../models/PaymentTransaction');
const DeferredCharge = require('../models/DeferredCharge');

// Record statuses: paid, pending, failed, cancelled, refunded (payments) and deferred, cancelled (deferred charges).
const PAYMENT_STATUS = { succeeded: 'paid', pending: 'pending', failed: 'failed', cancelled: 'cancelled' };

function paymentStatus(payment) {
  if (payment.status === 'succeeded' && payment.refundedAt) return 'refunded';
  return PAYMENT_STATUS[payment.status] || payment.status;
}

function deferredStatus(charge) {
  return charge.status === 'outstanding' ? 'deferred' : charge.status;
}

function studentOf(student) {
  if (!student) return null;
  return { _id: student._id, fullName: student.fullName, studentId: student.studentId };
}

// The relevant date is the date of the latest financial event: the refund, else the payment, else the attempt.
function paymentToRecord(payment) {
  const status = paymentStatus(payment);
  return {
    id: `payment-${payment._id}`,
    kind: 'payment',
    student: studentOf(payment.student),
    request: String(payment.request),
    amount: payment.amount,
    currency: payment.currency,
    option: 'pay_now',
    method: payment.method,
    reference: payment.reference,
    date: status === 'refunded' ? payment.refundedAt : payment.paidAt || payment.createdAt,
    status,
  };
}

// DeferredCharge has no reference field of its own, so its id is its reference.
function deferredToRecord(charge) {
  return {
    id: `deferred-${charge._id}`,
    kind: 'deferred',
    student: studentOf(charge.student),
    request: String(charge.request),
    amount: charge.amount,
    currency: charge.currency,
    option: 'defer',
    method: null,
    installment: charge.installment,
    reference: String(charge._id),
    date: charge.status === 'cancelled' && charge.cancelledAt ? charge.cancelledAt : charge.confirmedAt,
    status: deferredStatus(charge),
  };
}

// "payment-<id>" or "deferred-<id>" -> { kind, docId }, or null when it is not a record id.
function parseRecordId(id) {
  const match = /^(payment|deferred)-([0-9a-f]{24})$/i.exec(String(id));
  return match ? { kind: match[1].toLowerCase(), docId: match[2] } : null;
}

// paymentFilter / deferredFilter are Mongo filters for each collection (empty = everything).
// Search and filters (reqs 99, 100) and the export (req 127) pass their own filters in.
async function loadRecords({ paymentFilter = {}, deferredFilter = {} } = {}) {
  const [payments, charges] = await Promise.all([
    PaymentTransaction.find(paymentFilter).populate('student', 'fullName studentId').lean(),
    DeferredCharge.find(deferredFilter).populate('student', 'fullName studentId').lean(),
  ]);
  return [...payments.map(paymentToRecord), ...charges.map(deferredToRecord)].sort(
    (a, b) => new Date(b.date) - new Date(a.date)
  );
}

module.exports = { paymentToRecord, deferredToRecord, parseRecordId, loadRecords };
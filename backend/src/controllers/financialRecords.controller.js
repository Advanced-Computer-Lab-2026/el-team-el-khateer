const User = require('../models/User');
const { loadRecords } = require('../services/financialRecords');
const { HttpError } = require('../middleware/errorHandler');

// Owner: M4 (98) + M8 (99, 100). M6's export (req 127) reuses buildFilters.
// buildFilters turns the query params (search, dateFrom, dateTo, option, status) into Mongo filters,
// one for payments and one for deferred charges. It is async because a student ID (like 64-10001)
// has to be looked up on the user first. Always call it as: await buildFilters(query)

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const NOTHING = { _id: { $in: [] } }; // matches no document
const OPTIONS = ['pay_now', 'defer'];
const STATUSES = ['paid', 'pending', 'failed', 'cancelled', 'refunded', 'deferred'];
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const text = (value) => (typeof value === 'string' ? value.trim() : '');

// A record's date is the same one M4's service shows: the latest financial event.
const PAYMENT_DATE = {
  $cond: [
    { $and: [{ $eq: ['$status', 'succeeded'] }, { $ne: [{ $ifNull: ['$refundedAt', null] }, null] }] },
    '$refundedAt',
    { $ifNull: ['$paidAt', '$createdAt'] },
  ],
};
const DEFERRED_DATE = {
  $cond: [
    { $and: [{ $eq: ['$status', 'cancelled'] }, { $ne: [{ $ifNull: ['$cancelledAt', null] }, null] }] },
    '$cancelledAt',
    '$confirmedAt',
  ],
};

// 'YYYY-MM-DD' -> start or end of that day (UTC).
function parseDay(value, name, endOfDay) {
  if (!DATE_ONLY.test(value)) throw new HttpError(400, `${name} must be a date like 2026-11-15`);
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${name} is not a valid date`);
  return date;
}

function dateCondition(dateExpression, from, to) {
  const parts = [];
  if (from) parts.push({ $gte: [dateExpression, from] });
  if (to) parts.push({ $lte: [dateExpression, to] });
  return { $expr: { $and: parts } };
}

async function buildFilters(query = {}) {
  const paymentAnd = [];
  const deferredAnd = [];

  // Req 99: one search term matched against the student ID, request ID, transaction reference
  // or deferred-charge reference. Matches are exact, so a partly typed id finds nothing.
  const term = text(query.search).slice(0, 100);
  if (term) {
    const students = await User.find({ studentId: new RegExp(`^${escapeRegex(term)}$`, 'i') })
      .select('_id')
      .lean();
    const studentIds = students.map((s) => s._id);

    const paymentOr = [{ reference: term.toUpperCase() }]; // transaction reference
    const deferredOr = [];
    if (studentIds.length) {
      paymentOr.push({ student: { $in: studentIds } });
      deferredOr.push({ student: { $in: studentIds } });
    }
    if (OBJECT_ID.test(term)) {
      paymentOr.push({ request: term }); // request ID
      deferredOr.push({ request: term }); // request ID
      deferredOr.push({ _id: term }); // deferred-charge reference (the charge id)
    }
    paymentAnd.push({ $or: paymentOr });
    deferredAnd.push(deferredOr.length ? { $or: deferredOr } : NOTHING);
  }

  // Req 100: date range (inclusive).
  const dateFrom = text(query.dateFrom);
  const dateTo = text(query.dateTo);
  if (dateFrom || dateTo) {
    const from = dateFrom ? parseDay(dateFrom, 'dateFrom', false) : null;
    const to = dateTo ? parseDay(dateTo, 'dateTo', true) : null;
    if (from && to && from > to) throw new HttpError(400, 'dateFrom cannot be after dateTo');
    paymentAnd.push(dateCondition(PAYMENT_DATE, from, to));
    deferredAnd.push(dateCondition(DEFERRED_DATE, from, to));
  }

  // Req 100: settlement option. Payments are "pay now", deferred charges are "add to next installment".
  const option = text(query.option);
  if (option) {
    if (!OPTIONS.includes(option)) throw new HttpError(400, `option must be one of: ${OPTIONS.join(', ')}`);
    if (option === 'pay_now') deferredAnd.push(NOTHING);
    else paymentAnd.push(NOTHING);
  }

  // Req 100: status, using the record statuses of M4's service.
  const status = text(query.status);
  if (status) {
    if (!STATUSES.includes(status)) throw new HttpError(400, `status must be one of: ${STATUSES.join(', ')}`);
    switch (status) {
      case 'paid':
        paymentAnd.push({ status: 'succeeded', refundedAt: null });
        deferredAnd.push(NOTHING);
        break;
      case 'refunded':
        paymentAnd.push({ status: 'succeeded', refundedAt: { $ne: null } });
        deferredAnd.push(NOTHING);
        break;
      case 'pending':
      case 'failed':
        paymentAnd.push({ status });
        deferredAnd.push(NOTHING);
        break;
      case 'cancelled': // a cancelled payment attempt or a cancelled deferred charge
        paymentAnd.push({ status: 'cancelled' });
        deferredAnd.push({ status: 'cancelled' });
        break;
      case 'deferred':
        paymentAnd.push(NOTHING);
        deferredAnd.push({ status: 'outstanding' });
        break;
      default:
        break;
    }
  }

  return {
    paymentFilter: paymentAnd.length ? { $and: paymentAnd } : {},
    deferredFilter: deferredAnd.length ? { $and: deferredAnd } : {},
  };
}

// GET /  (Coordinator / Administrator, reqs 98, 99, 100)
async function listFinancialRecords(req, res, next) {
  try {
    res.json(await loadRecords(await buildFilters(req.query)));
  } catch (err) {
    next(err);
  }
}

module.exports = { buildFilters, listFinancialRecords };
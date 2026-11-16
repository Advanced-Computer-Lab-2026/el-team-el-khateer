const User = require('../models/User');
const { loadRecords } = require('../services/financialRecords');

// Owner: M4 (98) + M8 (99, 100). M6's export (req 127) reuses buildFilters.
// buildFilters turns the query params into Mongo filters, one for payments and one for deferred charges.
// It is async because a student ID (like 64-10001) has to be looked up on the user first.

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const NOTHING = { _id: { $in: [] } }; // matches no document
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function buildFilters(query = {}) {
  const paymentAnd = [];
  const deferredAnd = [];

  // Req 99: one search term matched against the student ID, request ID, transaction reference
  // or deferred-charge reference. Matches are exact, so a partly typed id finds nothing.
  const term = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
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

  // Req 100 adds its date, settlement option and status conditions to paymentAnd / deferredAnd here.

  return {
    paymentFilter: paymentAnd.length ? { $and: paymentAnd } : {},
    deferredFilter: deferredAnd.length ? { $and: deferredAnd } : {},
  };
}

// GET /  (Coordinator / Administrator, reqs 98, 99)
async function listFinancialRecords(req, res, next) {
  try {
    res.json(await loadRecords(await buildFilters(req.query)));
  } catch (err) {
    next(err);
  }
}

module.exports = { buildFilters, listFinancialRecords };
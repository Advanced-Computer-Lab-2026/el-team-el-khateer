const { loadRecords } = require('../services/financialRecords');

// Hook for M8 (reqs 99, 100): turn the query params (search, date, option, status) into Mongo
// filters, one for payments and one for deferred charges. M6's export (req 127) reuses it.
function buildFilters(query) {
  return { paymentFilter: {}, deferredFilter: {} };
}

// GET /  (Coordinator / Administrator, req 98)
async function listFinancialRecords(req, res, next) {
  try {
    res.json(await loadRecords(buildFilters(req.query)));
  } catch (err) {
    next(err);
  }
}

module.exports = { buildFilters, listFinancialRecords };
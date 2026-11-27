const { buildFilters } = require('./financialRecords.controller');
const { loadRecords } = require('../services/financialRecords');
const { sendCsv, csvFilename } = require('../services/csvExport');

// Owner: M6 - Requirement 127: export the displayed extra-hours financial records as a CSV file.
//   GET /api/financial-records/export?search=&dateFrom=&dateTo=&option=&status=
// Uses M8's buildFilters (reqs 99, 100) and M4's loadRecords (req 98), so the file always holds
// the same records as the page with the same search and filters, newest first.

const OPTION_LABEL = { pay_now: 'Pay now', defer: 'Add to next installment' };
const METHOD_LABEL = { wallet: 'Wallet', gateway: 'Online payment' };
const STATUS_LABEL = {
  paid: 'Paid',
  pending: 'Pending',
  failed: 'Failed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  deferred: 'Deferred',
};

const COLUMNS = [
  { header: 'Student ID', value: 'student.studentId' },
  { header: 'Student name', value: 'student.fullName' },
  { header: 'Request ID', value: 'request' },
  { header: 'Amount', value: 'amount' },
  { header: 'Currency', value: 'currency' },
  { header: 'Settlement option', value: (r) => OPTION_LABEL[r.option] || r.option },
  { header: 'Payment method', value: (r) => METHOD_LABEL[r.method] || r.method },
  { header: 'Installment', value: 'installment' },
  { header: 'Reference', value: 'reference' },
  { header: 'Date', value: 'date', type: 'datetime' },
  { header: 'Status', value: (r) => STATUS_LABEL[r.status] || r.status },
];

async function exportFinancialRecords(req, res, next) {
  try {
    const records = await loadRecords(await buildFilters(req.query)); // bad filters -> 400, same as the page
    sendCsv(res, csvFilename('financial-records'), records, COLUMNS);
  } catch (err) {
    next(err);
  }
}

module.exports = { exportFinancialRecords };

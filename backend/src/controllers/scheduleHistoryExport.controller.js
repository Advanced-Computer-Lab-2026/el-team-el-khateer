const ScheduleActivity = require('../models/ScheduleActivity');
const { buildFilter } = require('./scheduleHistory.controller');
const { sendCsv, csvFilename } = require('../services/csvExport');

// Owner: M6 - Requirement 126: export the displayed schedule activity history as a CSV file.
//   GET /api/schedule-history/export?search=&action=&dateFrom=&dateTo=
// Uses M1's buildFilter() (reqs 124, 125), so the file always holds the same entries as the page
// with the same search and filters, newest first. Columns match the table on the page.

// Safety cap so one click can never build a huge file (the page itself shows up to 500).
const EXPORT_LIMIT = 10000;

const COLUMNS = [
  { header: 'Student ID', value: 'studentNumber' },
  { header: 'Action', value: 'action' },
  { header: 'Version', value: 'version' },
  { header: 'Staff member', value: 'staffName' },
  { header: 'Email', value: 'staffEmail' },
  { header: 'Role', value: 'staffRole' },
  { header: 'Date and time', value: 'createdAt', type: 'datetime' },
  { header: 'Reopening reason', value: 'reason' },
];

async function exportHistory(req, res, next) {
  try {
    const filter = buildFilter(req.query); // bad dates or action -> 400, same messages as the page
    const entries = await ScheduleActivity.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(EXPORT_LIMIT)
      .select(COLUMNS.map((c) => c.value).join(' '))
      .lean();
    sendCsv(res, csvFilename('schedule-history'), entries, COLUMNS);
  } catch (err) {
    next(err);
  }
}

module.exports = { exportHistory };

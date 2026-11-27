const mongoose = require('mongoose');
const ScheduleActivity = require('../models/ScheduleActivity');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

// Owner: M1 (123-125). Read-only view of the schedule history that scheduleActivity.record() writes
// when a schedule is processed (req 81) or reopened (req 82).
//   GET /api/schedule-history                    every advising student, newest first (global page)
//   GET /api/schedule-history/student/:studentId one student's history (student details page)
// buildFilter() turns the query string (search, action, dateFrom, dateTo) into a Mongo filter.

const LIMIT = 500;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// 'YYYY-MM-DD' -> start or end of that day (UTC).
function parseDay(value, name, endOfDay) {
  if (!DATE_ONLY.test(value)) throw new HttpError(400, `${name} must be a date like 2026-11-15`);
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${name} is not a valid date`);
  return date;
}
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One entry as the pages show it: student ID, action, version, staff member, date and time, reopen reason.
function toEntry(a) {
  return {
    id: a._id,
    studentId: a.studentNumber,
    action: a.action,
    version: a.version,
    staff: { fullName: a.staffName, email: a.staffEmail, role: a.staffRole },
    date: a.createdAt,
    reason: a.reason || '',
  };
}

function buildFilter(query = {}) {
  const filter = {};

  // Req 124: filter by action type (Processed or Reopened) and by date range (inclusive).
  const action = typeof query.action === 'string' ? query.action.trim() : '';
  if (action) {
    if (!ScheduleActivity.ACTIONS.includes(action)) {
      throw new HttpError(400, `action must be one of: ${ScheduleActivity.ACTIONS.join(', ')}`);
    }
    filter.action = action;
  }

  const dateFrom = typeof query.dateFrom === 'string' ? query.dateFrom.trim() : '';
  const dateTo = typeof query.dateTo === 'string' ? query.dateTo.trim() : '';
  if (dateFrom || dateTo) {
    const from = dateFrom ? parseDay(dateFrom, 'dateFrom', false) : null;
    const to = dateTo ? parseDay(dateTo, 'dateTo', true) : null;
    if (from && to && from > to) throw new HttpError(400, 'dateFrom cannot be after dateTo');
    filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  }

  // Req 125: one search term matched (partly, any letter case) against the student ID,
  // the staff member's full name or the staff member's GUC email.
  const term = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  if (term) {
    const contains = new RegExp(escapeRegex(term), 'i');
    filter.$or = [{ studentNumber: contains }, { staffName: contains }, { staffEmail: contains }];
  }

  return filter;
}

async function find(filter) {
  const entries = await ScheduleActivity.find(filter).sort({ createdAt: -1, _id: -1 }).limit(LIMIT).lean();
  return entries.map(toEntry);
}

async function listHistory(req, res, next) {
  try {
    res.json(await find(buildFilter(req.query)));
  } catch (err) {
    next(err);
  }
}

// :studentId is the student's user id (what the details page has) or the student ID like 64-10001.
async function listStudentHistory(req, res, next) {
  try {
    const { studentId } = req.params;
    const student = mongoose.isValidObjectId(studentId)
      ? await User.findOne({ _id: studentId, role: 'student' }).select('_id').lean()
      : await User.findOne({ studentId, role: 'student' }).select('_id').lean();
    if (!student) throw new HttpError(404, 'Student not found');
    res.json(await find({ ...buildFilter(req.query), student: student._id }));
  } catch (err) {
    next(err);
  }
}

module.exports = { listHistory, listStudentHistory, buildFilter };

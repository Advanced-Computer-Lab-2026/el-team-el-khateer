const mongoose = require('mongoose');
const ScheduleActivity = require('../models/ScheduleActivity');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

// Owner: M1 (123-125). Read-only view of the schedule history that scheduleActivity.record() writes
// when a schedule is processed (req 81) or reopened (req 82).
//   GET /api/schedule-history                    every advising student, newest first (global page)
//   GET /api/schedule-history/student/:studentId one student's history (student details page)
// buildFilter() turns the query string into a Mongo filter; the search (125) and the filters (124)
// are added to it by their own branches.

const LIMIT = 500;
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

// Owner: M1. The ONLY way to write schedule history: record() when a schedule is processed
// (req 81) or reopened (req 82). Call it after the schedule change itself succeeded.
//
//   const { record } = require('../services/scheduleActivity');
//   await record({ schedule: schedule._id, student: schedule.student, action: 'Processed',
//                  version: schedule.version, performedBy: req.user });
//   await record({ schedule: schedule._id, student: schedule.student, action: 'Reopened',
//                  version: schedule.version, performedBy: req.user, reason: req.body.reason });
//
// `student` and `performedBy` may be a User document or just an id.
const User = require('../models/User');
const ScheduleActivity = require('../models/ScheduleActivity');
const { HttpError } = require('../middleware/errorHandler');

const { ACTIONS } = ScheduleActivity;

async function resolveUser(userOrId, label) {
  if (userOrId && userOrId.fullName && userOrId.email) return userOrId; // already a full User document
  const user = userOrId ? await User.findById(userOrId) : null;
  if (!user) throw new HttpError(404, `${label} not found`);
  return user;
}

async function record({ schedule, student, action, version, performedBy, reason } = {}) {
  if (!schedule) throw new HttpError(400, 'schedule is required');
  if (!ACTIONS.includes(action)) {
    throw new HttpError(400, `action must be one of: ${ACTIONS.join(', ')}`);
  }
  if (!Number.isInteger(version) || version < 1) {
    throw new HttpError(400, 'version must be a whole number of 1 or more');
  }

  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  if (action === 'Reopened' && !cleanReason) {
    throw new HttpError(400, 'A reason is required when reopening a schedule');
  }

  const [studentDoc, staffDoc] = await Promise.all([
    resolveUser(student, 'Student'),
    resolveUser(performedBy, 'Staff member'),
  ]);
  if (studentDoc.role !== 'student' || !studentDoc.studentId) {
    throw new HttpError(400, 'student must be a student account');
  }
  if (staffDoc.role === 'student') {
    throw new HttpError(400, 'performedBy must be a staff account');
  }

  return ScheduleActivity.create({
    schedule,
    student: studentDoc._id,
    studentNumber: studentDoc.studentId,
    action,
    version,
    performedBy: staffDoc._id,
    staffName: staffDoc.fullName,
    staffEmail: staffDoc.email,
    staffRole: staffDoc.role,
    ...(action === 'Reopened' ? { reason: cleanReason } : {}),
  });
}

module.exports = { record, ACTIONS };
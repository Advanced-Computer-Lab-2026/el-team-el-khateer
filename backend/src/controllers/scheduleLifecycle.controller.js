// Owner: M1 - requirement 80: mark a completed and valid advising schedule as Ready for Student Review.
// Requirements 81 (process) and 82 (reopen) are added in the next branches.
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { validateSchedule } = require('../services/scheduleValidator');
const eventBus = require('../services/eventBus');

const STATUS_LABELS = {
  draft: 'Draft',
  ready_for_review: 'Ready for Student Review',
  processed: 'Processed',
};

async function loadContext(scheduleId) {
  if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
  const schedule = await AdvisingSchedule.findById(scheduleId).lean();
  if (!schedule) throw new HttpError(404, 'Schedule not found');

  const student = await User.findById(schedule.student).lean();
  if (!student || student.role !== 'student' || student.studentType !== 'advising') {
    throw new HttpError(404, 'Advising student not found');
  }
  const term = await Term.findById(schedule.term).lean();
  if (!term) throw new HttpError(404, 'Academic term not found');

  return { schedule, student, term };
}

// Can this schedule be marked Ready for Student Review? Returns the reasons it cannot.
// A completed schedule has at least one course, every required lecture/tutorial/lab slot assigned
// (M6's validator reports missing slots) and no validation issue left (req 80).
async function checkReady(schedule, student, term) {
  const blockers = [];
  if (schedule.status !== 'draft') {
    blockers.push(`The schedule is ${STATUS_LABELS[schedule.status] || schedule.status}, not Draft`);
  }
  if (!schedule.courses || schedule.courses.length === 0) {
    blockers.push('The schedule has no courses yet');
  }
  const validation = await validateSchedule(schedule, student, term);
  if (!validation.valid) {
    blockers.push(
      `${validation.issueCount} validation issue${validation.issueCount === 1 ? '' : 's'} must be fixed first (see the validation panel)`
    );
  }
  return { canMarkReady: blockers.length === 0, blockers, issues: validation.issues };
}

// GET /api/schedule-lifecycle/:scheduleId
// The schedule's status and whether it can be marked Ready for Student Review.
exports.getStatus = async (req, res, next) => {
  try {
    const { schedule, student, term } = await loadContext(req.params.scheduleId);
    const ready = await checkReady(schedule, student, term);
    res.json({
      scheduleId: schedule._id,
      status: schedule.status,
      statusLabel: STATUS_LABELS[schedule.status] || schedule.status,
      version: schedule.version,
      readyAt: schedule.readyAt || null,
      processedAt: schedule.processedAt || null,
      ...ready,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/schedule-lifecycle/:scheduleId/ready   body: { version? }   (req 80)
// Draft -> Ready for Student Review. The advising student can then view it (read-only) and submit
// pre-processing slot-change requests. Nobody can edit the draft itself while it is in review.
exports.markReady = async (req, res, next) => {
  try {
    const body = req.body || {};
    const { schedule, student, term } = await loadContext(req.params.scheduleId);
    if (Number.isInteger(body.version) && body.version !== schedule.version) {
      throw new HttpError(409, 'The schedule changed while you were viewing it. Reload and try again');
    }

    const ready = await checkReady(schedule, student, term);
    if (!ready.canMarkReady) {
      throw new HttpError(400, `Cannot mark as Ready for Student Review: ${ready.blockers.join('. ')}.`);
    }

    // Atomic: only a draft that nobody changed since it was checked moves to review.
    const updated = await AdvisingSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'draft', version: schedule.version },
      { $set: { status: 'ready_for_review', readyAt: new Date() }, $inc: { version: 1 } },
      { new: true }
    ).lean();
    if (!updated) {
      throw new HttpError(409, 'The schedule changed while you were viewing it. Reload and try again');
    }

    // M2's notification listener tells the advising student (docs/EVENTS.md, req 117).
    eventBus.emit('schedule.ready', {
      scheduleId: String(updated._id),
      studentId: String(student._id),
      staffId: String(req.user._id),
    });

    res.json({
      message: `${student.fullName}'s schedule is now Ready for Student Review.`,
      schedule: updated,
    });
  } catch (err) {
    next(err);
  }
};

// Owner: M1 - requirement 80: mark a completed and valid advising schedule as Ready for Student Review.
//              requirement 81: process (finalize) a valid advising schedule.
//              requirement 82: reopen a processed advising schedule with a reason.
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { validateSchedule } = require('../services/scheduleValidator');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const eventBus = require('../services/eventBus');
const { record } = require('../services/scheduleActivity');

// Models from branches that may not be merged yet (M9's slot-change requests). Until the model
// exists the check is skipped instead of crashing the server; it switches on once it is merged.
function loadModel(path) {
  try {
    return require(path);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') return null;
    throw err;
  }
}
const getSlotChangeRequest = () => loadModel('../models/SlotChangeRequest');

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

// Can this schedule be processed? Returns the reasons it cannot (req 81).
// Processing is blocked while any slot-change request is Pending or while a required approval
// (extra hours, mandatory-course removal) or payment choice (approved extra hours not yet paid
// or deferred) remains unresolved. The schedule must still be valid.
async function checkProcess(schedule, student, term) {
  const blockers = [];
  if (schedule.status !== 'ready_for_review') {
    blockers.push(
      `The schedule is ${STATUS_LABELS[schedule.status] || schedule.status}; mark it Ready for Student Review first`
    );
  }

  const SlotChangeRequest = getSlotChangeRequest();
  const [slotChanges, pendingExtra, unpaidExtra, pendingRemovals, validation] = await Promise.all([
    SlotChangeRequest ? SlotChangeRequest.countDocuments({ student: student._id, status: 'pending' }) : 0,
    ExtraHoursRequest.countDocuments({ student: student._id, term: term._id, status: 'pending' }),
    ExtraHoursRequest.countDocuments({
      student: student._id,
      term: term._id,
      status: 'approved',
      settlementStatus: 'unpaid',
    }),
    MandatoryRemovalRequest.countDocuments({ student: student._id, term: term._id, status: 'pending' }),
    validateSchedule(schedule, student, term),
  ]);

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (slotChanges) blockers.push(`${plural(slotChanges, 'slot-change request')} still pending`);
  if (pendingExtra) blockers.push(`${plural(pendingExtra, 'extra-hours request')} waiting for the coordinator's approval`);
  if (unpaidExtra) blockers.push(`Approved extra hours waiting for the student's payment choice (pay or defer)`);
  if (pendingRemovals) blockers.push(`${plural(pendingRemovals, 'mandatory-course removal request')} waiting for a decision`);
  if (!validation.valid) {
    blockers.push(
      `${validation.issueCount} validation issue${validation.issueCount === 1 ? '' : 's'} must be fixed first (see the validation panel)`
    );
  }
  return { canProcess: blockers.length === 0, processBlockers: blockers };
}

// GET /api/schedule-lifecycle/:scheduleId
// The schedule's status and whether it can be marked Ready for Student Review.
exports.getStatus = async (req, res, next) => {
  try {
    const { schedule, student, term } = await loadContext(req.params.scheduleId);
    const ready = await checkReady(schedule, student, term);
    const processing = schedule.status === 'ready_for_review'
      ? await checkProcess(schedule, student, term)
      : { canProcess: false, processBlockers: [] };
    res.json({
      scheduleId: schedule._id,
      status: schedule.status,
      statusLabel: STATUS_LABELS[schedule.status] || schedule.status,
      version: schedule.version,
      readyAt: schedule.readyAt || null,
      processedAt: schedule.processedAt || null,
      ...ready,
      ...processing,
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

// POST /api/schedule-lifecycle/:scheduleId/process   body: { version? }   (req 81)
// Ready for Student Review -> Processed. Finalizes the schedule: the student can view and download it,
// but can no longer submit a pre-processing slot-change request. Recorded in the schedule history.
exports.processSchedule = async (req, res, next) => {
  try {
    const body = req.body || {};
    const { schedule, student, term } = await loadContext(req.params.scheduleId);
    if (Number.isInteger(body.version) && body.version !== schedule.version) {
      throw new HttpError(409, 'The schedule changed while you were viewing it. Reload and try again');
    }

    const check = await checkProcess(schedule, student, term);
    if (!check.canProcess) {
      throw new HttpError(400, `Cannot process the schedule: ${check.processBlockers.join('. ')}.`);
    }

    // Atomic: only a review-ready schedule that nobody changed since it was checked is processed.
    const updated = await AdvisingSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'ready_for_review', version: schedule.version },
      { $set: { status: 'processed', processedAt: new Date() }, $inc: { version: 1 } },
      { new: true }
    ).lean();
    if (!updated) {
      throw new HttpError(409, 'The schedule changed while you were viewing it. Reload and try again');
    }

    // Schedule history (M1 foundation, shown in Part 2).
    await record({
      schedule: updated._id,
      student,
      action: 'Processed',
      version: updated.version,
      performedBy: req.user,
    });

    // M2's notification listener tells the advising student (docs/EVENTS.md, req 117).
    eventBus.emit('schedule.processed', {
      scheduleId: String(updated._id),
      studentId: String(student._id),
      staffId: String(req.user._id),
    });

    res.json({
      message: `${student.fullName}'s schedule has been processed. It is now final.`,
      schedule: updated,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/schedule-lifecycle/:scheduleId/reopen   body: { reason, version? }   (req 82)
// Processed -> Draft. A reason is required. The schedule is hidden from the student again until it is
// completed, validated and marked Ready for Student Review again. Recorded in the schedule history.
exports.reopenSchedule = async (req, res, next) => {
  try {
    const body = req.body || {};
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason) throw new HttpError(400, 'A reason is required to reopen the schedule');
    if (reason.length > 1000) throw new HttpError(400, 'The reason must be at most 1000 characters');

    const { schedule, student } = await loadContext(req.params.scheduleId);
    if (schedule.status !== 'processed') {
      throw new HttpError(
        400,
        `Only a processed schedule can be reopened; this one is ${STATUS_LABELS[schedule.status] || schedule.status}`
      );
    }
    if (Number.isInteger(body.version) && body.version !== schedule.version) {
      throw new HttpError(409, 'The schedule changed while you were viewing it. Reload and try again');
    }

    // Atomic: only a processed schedule that nobody changed since it was loaded goes back to Draft.
    const updated = await AdvisingSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'processed', version: schedule.version },
      { $set: { status: 'draft' }, $unset: { readyAt: 1, processedAt: 1 }, $inc: { version: 1 } },
      { new: true }
    ).lean();
    if (!updated) {
      throw new HttpError(409, 'The schedule changed while you were viewing it. Reload and try again');
    }

    // Schedule history (M1 foundation, shown in Part 2). The reason is stored with the record.
    await record({
      schedule: updated._id,
      student,
      action: 'Reopened',
      version: updated.version,
      performedBy: req.user,
      reason,
    });

    // M2's notification listener tells the advising student (docs/EVENTS.md).
    eventBus.emit('schedule.reopened', {
      scheduleId: String(updated._id),
      studentId: String(student._id),
      staffId: String(req.user._id),
      reason,
    });

    res.json({
      message: `${student.fullName}'s schedule was reopened and is back to Draft. It is hidden from the student until it is marked Ready for Student Review again.`,
      schedule: updated,
    });
  } catch (err) {
    next(err);
  }
};

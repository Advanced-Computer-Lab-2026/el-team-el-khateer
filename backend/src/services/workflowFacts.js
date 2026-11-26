// Loads the facts behind every student's Workflow Status and turns them into status, Blocking Step
// and last update (reqs 6, 8, 9, 50, 53, 59, 122). Used by the Students list, the Advising Students
// list, the student details page, the profile page and the Coordinator dashboard, so every screen
// shows the same value. Nothing is stored: the status is calculated on every read.
//
// Batched: each call runs a fixed number of queries for the whole set of students, never one
// query per student.
const StudentSchedule = require('../models/StudentSchedule');
const SwapRequest = require('../models/SwapRequest');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const ScheduleActivity = require('../models/ScheduleActivity');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const Term = require('../models/Term');
const { getCurrentTerm } = require('./termService');
const { getWorkflowStatus, getBlockingStep, getLastUpdate } = require('./workflowStatus');

const idOf = (v) => String(v && v._id ? v._id : v);
const time = (d) => (d ? new Date(d).getTime() : 0);
const latest = (...dates) => {
  const best = Math.max(0, ...dates.map(time));
  return best ? new Date(best) : undefined;
};

function groupBy(list, keyOf) {
  const map = new Map();
  for (const item of list) {
    const key = keyOf(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

// ---------------------------------------------------------------------------------------------
// Normal students: Standard Schedule + whole-schedule swap requests
// ---------------------------------------------------------------------------------------------
async function loadNormalFacts(ids, termName, factsById) {
  if (!ids.length) return;
  const [schedules, swaps, terms] = await Promise.all([
    StudentSchedule.find({ student: { $in: ids } }).select('student term updatedAt').lean(),
    SwapRequest.find({ $or: [{ requester: { $in: ids } }, { completedBy: { $in: ids } }] })
      .select('requester completedBy term status updatedAt')
      .lean(),
    Term.find().select('season academicYear swapDeadline').lean(),
  ]);

  const swapDeadline = new Map(terms.map((t) => [`${t.season} ${t.academicYear}`, time(t.swapDeadline)]));
  const now = Date.now();
  // An Open request past its term's swap deadline counts as Expired, whether or not the
  // sweep that stores that change has run yet.
  const effectiveStatus = (swap) =>
    swap.status === 'Open' && swapDeadline.get(swap.term) && swapDeadline.get(swap.term) < now ? 'Expired' : swap.status;

  const schedulesByStudent = groupBy(schedules, (s) => idOf(s.student));
  const swapsByStudent = new Map();
  const addSwap = (studentId, swap) => {
    if (!swapsByStudent.has(studentId)) swapsByStudent.set(studentId, []);
    swapsByStudent.get(studentId).push(swap);
  };
  for (const swap of swaps) {
    addSwap(idOf(swap.requester), swap);
    // The student who completed someone else's request also swapped schedules.
    if (swap.completedBy && swap.status === 'Completed') addSwap(idOf(swap.completedBy), swap);
  }

  for (const id of ids) {
    const key = String(id);
    const own = schedulesByStudent.get(key) || [];
    const inTerm = termName ? own.filter((s) => s.term === termName) : own;
    const schedule = [...(inTerm.length ? inTerm : own)].sort((a, b) => time(b.updatedAt) - time(a.updatedAt))[0] || null;

    const ownSwaps = swapsByStudent.get(key) || [];
    const termSwaps = termName ? ownSwaps.filter((s) => s.term === termName) : ownSwaps;
    const swap = [...termSwaps].sort((a, b) => time(b.updatedAt) - time(a.updatedAt))[0] || null;

    factsById.set(key, {
      schedule: schedule ? { updatedAt: schedule.updatedAt } : null,
      latestSwapRequest: swap ? { status: effectiveStatus(swap), at: swap.updatedAt } : null,
      lastActionAt: latest(schedule && schedule.updatedAt, swap && swap.updatedAt),
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Advising students: Advising Schedule + slot-change / extra-hours / removal requests + history
// ---------------------------------------------------------------------------------------------
async function loadAdvisingFacts(ids, currentTerm, factsById) {
  if (!ids.length) return;
  const [schedules, slotChanges, extraHours, removals] = await Promise.all([
    AdvisingSchedule.find({ student: { $in: ids } }).select('student term status readyAt updatedAt').lean(),
    SlotChangeRequest.find({ student: { $in: ids } }).select('student term status updatedAt').lean(),
    ExtraHoursRequest.find({ student: { $in: ids } }).select('student term status settlementStatus updatedAt').lean(),
    MandatoryRemovalRequest.find({ student: { $in: ids } }).select('student term status updatedAt').lean(),
  ]);

  const schedulesByStudent = groupBy(schedules, (s) => idOf(s.student));
  const chosen = new Map(); // student -> the schedule of the current term (else the latest one)
  for (const [student, own] of schedulesByStudent) {
    const inTerm = currentTerm ? own.filter((s) => idOf(s.term) === idOf(currentTerm._id)) : [];
    const pool = inTerm.length ? inTerm : own;
    chosen.set(student, [...pool].sort((a, b) => time(b.updatedAt) - time(a.updatedAt))[0]);
  }

  // Reopened: the schedule history says it was reopened and it has not been marked Ready for
  // Student Review since (reopening clears readyAt; marking ready again sets a newer one).
  const scheduleIds = [...chosen.values()].map((s) => s._id);
  const reopenEvents = scheduleIds.length
    ? await ScheduleActivity.find({ schedule: { $in: scheduleIds }, action: 'Reopened' }).select('schedule createdAt').lean()
    : [];
  const lastReopened = new Map();
  for (const event of reopenEvents) {
    const key = idOf(event.schedule);
    if (time(event.createdAt) > time(lastReopened.get(key))) lastReopened.set(key, event.createdAt);
  }

  const slotsByStudent = groupBy(slotChanges, (r) => idOf(r.student));
  const extraByStudent = groupBy(extraHours, (r) => idOf(r.student));
  const removalsByStudent = groupBy(removals, (r) => idOf(r.student));

  for (const id of ids) {
    const key = String(id);
    const schedule = chosen.get(key);
    if (!schedule) {
      factsById.set(key, { schedule: null, pendingChangeRequests: 0, pendingApprovals: 0 });
      continue;
    }

    const inScope = (list) => (list || []).filter((r) => idOf(r.term) === idOf(schedule.term));
    const slots = slotsByStudent.get(key) || [];
    const extra = inScope(extraByStudent.get(key));
    const removalsInTerm = inScope(removalsByStudent.get(key));
    const slotsInTerm = inScope(slots);

    const isPending = (r) => r.status === 'pending';
    // Like the process check in the schedule lifecycle: any pending slot-change request counts.
    const pendingChangeRequests = slots.filter(isPending).length;
    const pendingApprovals = extra.filter(isPending).length + removalsInTerm.filter(isPending).length;
    const awaitingPaymentChoice = extra.some((r) => r.status === 'approved' && r.settlementStatus === 'unpaid');
    const deferredToInstallment = extra.some((r) => r.status === 'approved' && r.settlementStatus === 'deferred');

    const reopenedAt = lastReopened.get(idOf(schedule._id));
    const state = schedule.status === 'reopened' ? 'draft' : schedule.status;
    const reopened =
      schedule.status === 'reopened' ||
      (state === 'draft' && Boolean(reopenedAt) && (!schedule.readyAt || time(schedule.readyAt) < time(reopenedAt)));

    // Ready to Process: in review, nothing left to decide or pay, and something raised during the
    // review (slot change, approval, payment) has been resolved since it was marked ready.
    const resolvedSinceReady =
      Boolean(schedule.readyAt) &&
      [...slotsInTerm, ...extra, ...removalsInTerm].some((r) => !isPending(r) && time(r.updatedAt) >= time(schedule.readyAt));
    const readyToProcess =
      state === 'ready_for_review' &&
      pendingChangeRequests === 0 &&
      pendingApprovals === 0 &&
      !awaitingPaymentChoice &&
      resolvedSinceReady;

    factsById.set(key, {
      schedule: { state, reopened, updatedAt: schedule.updatedAt, readyAt: schedule.readyAt },
      pendingChangeRequests,
      pendingApprovals,
      awaitingPaymentChoice,
      deferredToInstallment,
      readyToProcess,
      lastActionAt: latest(
        schedule.updatedAt,
        reopenedAt,
        ...slotsInTerm.map((r) => r.updatedAt),
        ...extra.map((r) => r.updatedAt),
        ...removalsInTerm.map((r) => r.updatedAt)
      ),
    });
  }
}

// `students`: lean users with _id and studentType. Returns Map<studentId string, facts>.
async function loadWorkflowFacts(students) {
  const factsById = new Map();
  if (!students.length) return factsById;

  const currentTerm = await getCurrentTerm();
  const termName = currentTerm ? `${currentTerm.season} ${currentTerm.academicYear}` : null;

  const normalIds = students.filter((s) => s.studentType === 'normal').map((s) => s._id);
  const advisingIds = students.filter((s) => s.studentType === 'advising').map((s) => s._id);
  await Promise.all([
    loadNormalFacts(normalIds, termName, factsById),
    loadAdvisingFacts(advisingIds, currentTerm, factsById),
  ]);
  return factsById;
}

// Same calculation as the lists, for one student's status, blocking step and last update.
function calculateWorkflow(student, facts) {
  const workflowStatus = getWorkflowStatus(student, facts || {});
  return {
    workflowStatus,
    blockingStep: getBlockingStep(workflowStatus),
    lastUpdate: getLastUpdate(student, facts),
  };
}

// Adds workflowStatus, blockingStep and lastUpdate to every student with one batched load.
async function withWorkflow(students) {
  const factsById = await loadWorkflowFacts(students);
  return students.map((s) => ({ ...s, ...calculateWorkflow(s, factsById.get(String(s._id))) }));
}

// Same calculation for a single student (e.g. for the profile page).
async function getStudentWorkflow(student) {
  const factsById = await loadWorkflowFacts([student]);
  return calculateWorkflow(student, factsById.get(String(student._id)));
}

module.exports = { loadWorkflowFacts, calculateWorkflow, withWorkflow, getStudentWorkflow };

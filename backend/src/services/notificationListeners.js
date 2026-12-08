/**
 * services/notificationListeners.js  (reqs 117, 119, 120; docs/EVENTS.md)
 *
 * Subscribes to the event bus ONCE (registerNotificationListeners, called from server.js) and turns every
 * emitted event into notifications through notificationService.notify():
 *
 *   students     (117)  only the events of their own student type and their OWN requests
 *   advisor      (119)  an assigned student submits / withdraws a slot-change request
 *   coordinators (120)  graduation plan submitted; exit-exam, mandatory-removal, extra-hours and
 *                       financial-reversal requests that need action
 *
 * The emit sites only send ids (docs/EVENTS.md); names, course codes and amounts are loaded here.
 * Rules: a listener never throws into the request that emitted the event (everything is wrapped and
 * logged), and every per-record notification has a dedupeKey, so handling the same event twice never
 * creates a second notification.
 *
 * "Student assigned to an advisor" (req 119) is not an event: advisorAssignment.controller calls
 * notify(..., 'STUDENT_ASSIGNED') directly.
 */
const eventBus = require('./eventBus');
const { notify, notifyRole, ROLES } = require('./notificationService');

const User = require('../models/User');
const Course = require('../models/Course');
const SwapRequest = require('../models/SwapRequest');
const StudentSchedule = require('../models/StudentSchedule');
const StandardGroup = require('../models/StandardGroup');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const PaymentTransaction = require('../models/PaymentTransaction');
const DeferredCharge = require('../models/DeferredCharge');
const ExitExamRequest = require('../models/ExitExamRequest');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const GraduationPlan = require('../models/GraduationPlan');

const sid = (v) => (v === undefined || v === null ? null : String(v._id || v));

/** "Student" part of every template: { studentName, studentId (GUC number) }. */
async function studentLabel(studentId) {
  const student = studentId ? await User.findById(sid(studentId)).select('fullName studentId advisor').lean() : null;
  return {
    student,
    label: { studentName: student ? student.fullName : undefined, studentId: student ? student.studentId : undefined },
  };
}

async function nameOf(userId) {
  const user = userId ? await User.findById(sid(userId)).select('fullName').lean() : null;
  return user ? user.fullName : undefined;
}

const stampOf = (date) => (date ? new Date(date).getTime() : 'x');

const ADVISOR_OR_NULL = async (payloadAdvisorId, student) => sid(payloadAdvisorId) || sid(student && student.advisor);

/* ─────────────── Req 117: swaps (normal students) ─────────────── */

// A new open swap: the students who could complete it (same term, same courses, in one of the desired groups).
async function onSwapOpened({ swapId }) {
  const swap = await SwapRequest.findById(sid(swapId)).lean();
  if (!swap || swap.status !== 'Open') return;

  const key = (s) => (s.entries || []).map((e) => String(e.course)).sort().join(',');
  const [mine, desired, current] = await Promise.all([
    StudentSchedule.findOne({ student: swap.requester, term: swap.term, status: 'processed' }).select('entries').lean(),
    StandardGroup.find({ _id: { $in: swap.desiredGroups } }).select('studyGroup').lean(),
    StandardGroup.findById(swap.currentGroup).select('studyGroup').lean(),
  ]);
  const courseKey = swap.courseKey || (mine ? key(mine) : null);
  if (!courseKey) return;

  const candidates = await StudentSchedule.find({
    term: swap.term,
    status: 'processed',
    studentType: 'normal',
    group: { $in: swap.desiredGroups },
    student: { $ne: swap.requester },
  })
    .select('student group entries')
    .lean();

  const groupName = new Map(desired.map((g) => [String(g._id), g.studyGroup]));
  for (const schedule of candidates) {
    if (key(schedule) !== courseKey) continue; // exactly the same courses (same rule as GET /api/swaps/open)
    await notify(
      schedule.student,
      'SWAP_REQUEST_AVAILABLE',
      { requesterGroup: current ? current.studyGroup : undefined, yourGroup: groupName.get(String(schedule.group)) },
      { related: { kind: 'swap', id: String(swap._id) }, dedupeKey: `swap-opened:${swap._id}` }
    );
  }
}

// Both students are told their new group.
async function onSwapCompleted({ swapId, requesterId, completerId, requesterNewGroup, completerNewGroup }) {
  const groupOf = async (userId, given) => given || ((await User.findById(sid(userId)).select('studyGroup').lean()) || {}).studyGroup;
  const [requesterGroup, completerGroup] = await Promise.all([
    groupOf(requesterId, requesterNewGroup),
    groupOf(completerId, completerNewGroup),
  ]);
  const opts = { related: { kind: 'swap', id: sid(swapId) }, dedupeKey: `swap-completed:${sid(swapId)}` };
  await notify(sid(requesterId), 'SWAP_COMPLETED', { newGroup: requesterGroup }, opts);
  await notify(sid(completerId), 'SWAP_COMPLETED', { newGroup: completerGroup }, opts);
}

// Chain swap (3-4 students): everyone in the loop is told their new group. No one is told who the others are.
async function onSwapChainCompleted({ chainId, participants }) {
  const list = participants || [];
  const opts = { related: { kind: 'swap', id: sid(chainId) }, dedupeKey: `swap-chain:${sid(chainId)}` };
  for (const { studentId, newGroup } of list) {
    const group = newGroup ?? ((await User.findById(sid(studentId)).select('studyGroup').lean()) || {}).studyGroup;
    await notify(sid(studentId), 'SWAP_CHAIN_COMPLETED', { newGroup: group, chainSize: list.length }, opts);
  }
}

/* ─────────────── Req 117: advising schedule ─────────────── */

const scheduleHandler = (type) => async ({ scheduleId, studentId, reason }) => {
  // A schedule can be reopened and made ready again, so these are not deduplicated: one event, one message.
  await notify(sid(studentId), type, { reason }, { related: { kind: 'schedule', id: sid(scheduleId) } });
};

/* ─────────────── Req 119 / 117: slot changes ─────────────── */

async function slotChangeContext(requestId, studentId) {
  const request = await SlotChangeRequest.findById(sid(requestId)).select('course componentType responseNote').lean();
  const course = request ? await Course.findById(request.course).select('code').lean() : null;
  const { student, label } = await studentLabel(studentId);
  return { request, student, label, courseCode: course ? course.code : undefined };
}

const slotChangeToAdvisor = (type, dedupePrefix) => async ({ requestId, studentId, advisorId }) => {
  const { request, student, label, courseCode } = await slotChangeContext(requestId, studentId);
  const advisor = await ADVISOR_OR_NULL(advisorId, student);
  if (!advisor) return; // unassigned student: nobody to tell
  await notify(
    advisor,
    type,
    { ...label, courseCode, componentType: request ? request.componentType : undefined },
    { related: { kind: 'slotChange', id: sid(requestId) }, dedupeKey: `${dedupePrefix}:${sid(requestId)}` }
  );
};

async function onSlotChangeDecided({ requestId, studentId, decision }) {
  const { request, courseCode } = await slotChangeContext(requestId, studentId);
  await notify(
    sid(studentId),
    'SLOT_CHANGE_DECISION',
    { decision, courseCode, note: request ? request.responseNote : undefined },
    { related: { kind: 'slotChange', id: sid(requestId) }, dedupeKey: `slotchange-decided:${sid(requestId)}` }
  );
}

/* ─────────────── Extra hours, payments, refunds ─────────────── */

// Req 120: every coordinator.
async function onExtraHoursRequested({ requestId, studentId, advisorId }) {
  const [request, { label }, advisorName] = await Promise.all([
    ExtraHoursRequest.findById(sid(requestId)).select('hours amount').lean(),
    studentLabel(studentId),
    nameOf(advisorId),
  ]);
  await notifyRole(
    ROLES.COORDINATOR,
    'EXTRA_HOURS_REQUESTED',
    { ...label, advisorName, hours: request ? request.hours : undefined, amount: request ? request.amount : undefined },
    { related: { kind: 'extraHours', id: sid(requestId) }, dedupeKey: `extrahours-requested:${sid(requestId)}` }
  );
}

// Req 117: the student whose request it is.
async function onExtraHoursDecided({ requestId, studentId, decision }) {
  const request = await ExtraHoursRequest.findById(sid(requestId)).select('amount decisionNote').lean();
  await notify(
    sid(studentId),
    'EXTRA_HOURS_DECISION',
    { decision, amount: request ? request.amount : undefined, note: request ? request.decisionNote : undefined },
    { related: { kind: 'extraHours', id: sid(requestId) }, dedupeKey: `extrahours-decided:${sid(requestId)}` }
  );
}

async function onExtraHoursPaid({ requestId, studentId, transactionId }) {
  const tx = transactionId ? await PaymentTransaction.findById(sid(transactionId)).select('amount').lean() : null;
  await notify(
    sid(studentId),
    'PAYMENT_SUCCEEDED',
    { amount: tx ? tx.amount : undefined },
    { related: { kind: 'extraHours', id: sid(requestId) }, dedupeKey: transactionId ? `payment-succeeded:${sid(transactionId)}` : undefined }
  );
}

async function onPaymentFailed({ requestId, studentId }) {
  // One message per failed attempt (the emit has no attempt id, so no dedupeKey).
  await notify(sid(studentId), 'PAYMENT_FAILED', {}, { related: { kind: 'extraHours', id: sid(requestId) } });
}

async function onExtraHoursDeferred({ requestId, studentId, chargeId }) {
  const charge = chargeId ? await DeferredCharge.findById(sid(chargeId)).select('amount').lean() : null;
  await notify(
    sid(studentId),
    'DEFERRED_CHARGE_CONFIRMED',
    { amount: charge ? charge.amount : undefined },
    { related: { kind: 'extraHours', id: sid(requestId) }, dedupeKey: chargeId ? `deferred-confirmed:${sid(chargeId)}` : undefined }
  );
}

// Req 120: an approved request was cancelled while it was paid or deferred, so a refund / deferred-charge
// cancellation is waiting. The coordinator who cancelled it already sees the next step, so they are skipped.
async function onExtraHoursCancelled({ requestId, studentId, cancelledBy }) {
  const request = await ExtraHoursRequest.findById(sid(requestId)).select('amount settlementStatus').lean();
  if (!request || !['paid', 'deferred'].includes(request.settlementStatus)) return; // nothing to reverse
  const { label } = await studentLabel(studentId);
  const coordinators = await User.find({ role: ROLES.COORDINATOR, isActive: { $ne: false } }).select('_id');
  for (const c of coordinators.filter((u) => String(u._id) !== sid(cancelledBy))) {
    await notify(
      c._id,
      'FINANCIAL_REVERSAL_REQUESTED',
      { ...label, amount: request.amount },
      { related: { kind: 'extraHours', id: sid(requestId) }, dedupeKey: `reversal-requested:${sid(requestId)}` }
    );
  }
}

// Req 117: money went back to the wallet (toWallet !== false) or the deferred charge was removed (toWallet false).
async function onExtraHoursRefunded({ requestId, studentId, amount, toWallet }) {
  await notify(
    sid(studentId),
    'REFUND_ISSUED',
    { amount, toWallet },
    { related: { kind: 'extraHours', id: sid(requestId) }, dedupeKey: `refund:${sid(requestId)}` }
  );
}

/* ─────────────── Req 120: other requests that need a Coordinator ─────────────── */

async function onMandatoryRemovalRequested({ requestId, studentId, advisorId }) {
  const [request, { label }, advisorName] = await Promise.all([
    MandatoryRemovalRequest.findById(sid(requestId)).select('courseCode').lean(),
    studentLabel(studentId),
    nameOf(advisorId),
  ]);
  await notifyRole(
    ROLES.COORDINATOR,
    'REMOVAL_REQUESTED',
    { ...label, advisorName, courseCode: request ? request.courseCode : undefined },
    { related: { kind: 'mandatoryRemoval', id: sid(requestId) }, dedupeKey: `removal-requested:${sid(requestId)}` }
  );
}

async function onExitExamRequested({ requestId, studentId, advisorId, studentName, advisorName, courseCode }) {
  const request = courseCode ? null : await ExitExamRequest.findById(sid(requestId)).select('courseCode').lean();
  const { label } = await studentLabel(studentId);
  await notifyRole(
    ROLES.COORDINATOR,
    'EXIT_EXAM_REQUESTED',
    {
      ...label,
      studentName: studentName || label.studentName,
      advisorName: advisorName || (await nameOf(advisorId)),
      courseCode: courseCode || (request ? request.courseCode : undefined),
    },
    { related: { kind: 'exitExam', id: sid(requestId) }, dedupeKey: `exit-exam-requested:${sid(requestId)}` }
  );
}

async function onGraduationPlanSubmitted({ planId, studentId, advisorId }) {
  const [{ label }, advisorName, plan] = await Promise.all([
    studentLabel(studentId),
    nameOf(advisorId),
    GraduationPlan.findById(sid(planId)).select('submittedAt').lean(),
  ]);
  await notifyRole(
    ROLES.COORDINATOR,
    'GRADUATION_PLAN_SUBMITTED',
    { ...label, advisorName },
    // A rejected plan can be corrected and submitted again, so each submission has its own key.
    { related: { kind: 'graduationPlan', id: sid(planId) }, dedupeKey: `graduation-plan-submitted:${sid(planId)}:${stampOf(plan && plan.submittedAt)}` }
  );
}

/* ─────────────── Decisions: student (117) and advisor (EVENTS.md) ─────────────── */

async function onExitExamDecided({ requestId, studentId, advisorId, decision, courseCode, note }) {
  const request = courseCode ? null : await ExitExamRequest.findById(sid(requestId)).select('courseCode decisionNote').lean();
  const data = { decision, courseCode: courseCode || (request ? request.courseCode : undefined), note: note || (request ? request.decisionNote : undefined) };
  const related = { kind: 'exitExam', id: sid(requestId) };
  const { label } = await studentLabel(studentId);
  await notify(sid(studentId), 'EXIT_EXAM_DECISION', data, { related, dedupeKey: `exit-exam-decided:${sid(requestId)}` });
  if (advisorId) await notify(sid(advisorId), 'EXIT_EXAM_DECIDED_ADVISOR', { ...data, ...label }, { related, dedupeKey: `exit-exam-decided-advisor:${sid(requestId)}` });
}

async function onMandatoryRemovalDecided({ requestId, studentId, advisorId, decision }) {
  const request = await MandatoryRemovalRequest.findById(sid(requestId)).select('courseCode').lean();
  const { label } = await studentLabel(studentId);
  if (!advisorId) return;
  await notify(
    sid(advisorId),
    'REMOVAL_DECIDED',
    { ...label, decision, courseCode: request ? request.courseCode : undefined },
    { related: { kind: 'mandatoryRemoval', id: sid(requestId) }, dedupeKey: `removal-decided:${sid(requestId)}` }
  );
}

// Only an accepted plan reaches the student; a rejected one goes back to the advisor as a private draft (113, 114).
async function onGraduationPlanDecided({ planId, studentId, advisorId, decision, note }) {
  const accepted = ['accepted', 'approved'].includes(String(decision).toLowerCase());
  const related = { kind: 'graduationPlan', id: sid(planId) };
  // A plan rejected and resubmitted is decided more than once, so each decision has its own key.
  const plan = await GraduationPlan.findById(sid(planId)).select('decidedAt decisionNote').lean();
  const stamp = stampOf(plan && plan.decidedAt);
  if (accepted) {
    await notify(sid(studentId), 'GRADUATION_PLAN_DECISION', {}, { related, dedupeKey: `graduation-plan-accepted:${sid(planId)}` });
  }
  if (advisorId) {
    const { label } = await studentLabel(studentId);
    await notify(sid(advisorId), 'GRADUATION_PLAN_DECIDED_ADVISOR', { ...label, decision, note: note || (plan ? plan.decisionNote : undefined) }, { related, dedupeKey: `graduation-plan-decided-advisor:${sid(planId)}:${stamp}` });
  }
}

/* ─────────────── Registration ─────────────── */

const HANDLERS = {
  'swap.opened': onSwapOpened,
  'swap.completed': onSwapCompleted,
  'swap.chainCompleted': onSwapChainCompleted,
  'schedule.ready': scheduleHandler('SCHEDULE_READY_FOR_REVIEW'),
  'schedule.processed': scheduleHandler('SCHEDULE_PROCESSED'),
  'schedule.reopened': scheduleHandler('SCHEDULE_REOPENED'),
  'slotchange.submitted': slotChangeToAdvisor('SLOT_CHANGE_SUBMITTED', 'slotchange-submitted'),
  'slotchange.withdrawn': slotChangeToAdvisor('SLOT_CHANGE_WITHDRAWN', 'slotchange-withdrawn'),
  'slotchange.decided': onSlotChangeDecided,
  'extrahours.requested': onExtraHoursRequested,
  'extrahours.decided': onExtraHoursDecided,
  'extrahours.paid': onExtraHoursPaid,
  'extrahours.payment_failed': onPaymentFailed,
  'extrahours.deferred': onExtraHoursDeferred,
  'extrahours.cancelled': onExtraHoursCancelled,
  'extrahours.refunded': onExtraHoursRefunded,
  'mandatory_removal.requested': onMandatoryRemovalRequested,
  'mandatory_removal.decided': onMandatoryRemovalDecided,
  'exit_exam.requested': onExitExamRequested,
  'exit_exam.decided': onExitExamDecided,
  'graduation_plan.submitted': onGraduationPlanSubmitted,
  'graduation_plan.decided': onGraduationPlanDecided,
  // extrahours.withdrawn: the Coordinator needs no notification (req 96), so it has no listener.
};

let registered = false;

/** Call once after the database is connected. Calling it again does nothing. */
function registerNotificationListeners() {
  if (registered) return false;
  registered = true;
  for (const [event, handler] of Object.entries(HANDLERS)) {
    eventBus.on(event, (payload) => {
      // The emitter never waits for us and never sees our errors.
      Promise.resolve()
        .then(() => handler(payload || {}))
        .catch((err) => console.error(`[notifications] listener for "${event}" failed:`, err.message));
    });
  }
  console.log(`[notifications] ${Object.keys(HANDLERS).length} event listeners registered`);
  return true;
}

module.exports = { registerNotificationListeners, HANDLERS };

// Pure functions: student data + workflow facts in, status / blocking step / last update out.
// Workflow Status is always DERIVED ON READ from existing records. It is never stored and nobody
// can set it by hand (reqs 6, 50, 59, 122).
//
// `facts` is built by services/workflowFacts.js from real data:
//   Normal students (StudentSchedule + SwapRequest):
//     schedule:          { updatedAt } or null          the Standard Schedule for the term
//     latestSwapRequest: { status: 'Open' | 'Completed' | 'Withdrawn' | 'Expired', at } or null
//   Advising students (AdvisingSchedule + requests + schedule history):
//     schedule:               { state: 'draft' | 'ready_for_review' | 'processed', reopened, updatedAt } or null
//                             reopened = reopened after processing and not marked Ready for Student Review again
//     pendingChangeRequests:  number of pending slot-change requests
//     pendingApprovals:       number of pending extra-hours + mandatory-removal requests
//     awaitingPaymentChoice:  an approved extra-hours request is not paid or deferred yet
//     deferredToInstallment:  an extra-hours charge was added to the next installment
//     readyToProcess:         everything raised during the review has been resolved
//   Both: lastActionAt = latest of the relevant records

const BLOCKING_STEPS = {
  'Schedule Not Assigned': 'Coordinator must assign the student to a standard schedule group',
  'Schedule Assigned': 'None',
  'Swap Request Open': 'Waiting for an eligible student to complete the swap',
  'Swap Completed': 'None',
  'Swap Withdrawn': 'None',
  'Swap Expired': 'None',
  'Not Started': 'Advisor/Coordinator must create a draft schedule',
  'Draft': 'Advisor/Coordinator must complete and validate the draft',
  'Ready for Student Review': 'Waiting for student review before processing',
  'Change Request Pending': 'Advisor/Coordinator must approve or reject the slot-change request',
  'Pending Approval': 'Coordinator must decide the pending extra-hours or mandatory-removal request',
  'Awaiting Payment Choice': 'Student must pay now or defer to the next installment',
  'Deferred to Next Installment': 'Advisor/Coordinator must process the schedule',
  'Ready to Process': 'Advisor/Coordinator must process the schedule',
  'Processed': 'None',
  'Reopened': 'Advisor/Coordinator must complete, validate and mark Ready for Student Review again',
};

const NORMAL_STATUSES = [
  'Schedule Not Assigned', 'Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired',
];
const ADVISING_STATUSES = [
  'Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval',
  'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
];
const WORKFLOW_STATUSES = [...NORMAL_STATUSES, ...ADVISING_STATUSES];
const BLOCKING_STEP_LIST = [...new Set(WORKFLOW_STATUSES.map((s) => BLOCKING_STEPS[s]))];

function getNormalStatus(facts) {
  switch (facts.latestSwapRequest && facts.latestSwapRequest.status) {
    case 'Open': return 'Swap Request Open';
    case 'Completed': return 'Swap Completed';
    case 'Withdrawn': return 'Swap Withdrawn';
    case 'Expired': return 'Swap Expired';
    default: return facts.schedule ? 'Schedule Assigned' : 'Schedule Not Assigned';
  }
}

function getAdvisingStatus(facts) {
  const schedule = facts.schedule;
  if (!schedule) return 'Not Started';
  if (schedule.state === 'processed') return 'Processed';

  const inReview = schedule.state === 'ready_for_review';
  if (inReview && facts.pendingChangeRequests > 0) return 'Change Request Pending';
  if (facts.pendingApprovals > 0) return 'Pending Approval';
  if (facts.awaitingPaymentChoice) return 'Awaiting Payment Choice';

  if (!inReview) return schedule.reopened ? 'Reopened' : 'Draft';
  if (facts.deferredToInstallment) return 'Deferred to Next Installment';
  if (facts.readyToProcess) return 'Ready to Process';
  return 'Ready for Student Review';
}

// `facts` omitted (undefined) = the caller has not loaded workflow data. Pass `{}` for
// "loaded, but this student has no workflow data".
function getWorkflowStatus(student, facts) {
  if (facts === undefined) {
    return student.studentType === 'normal' ? 'Schedule Assigned' : 'Not Started';
  }
  return student.studentType === 'normal' ? getNormalStatus(facts) : getAdvisingStatus(facts);
}

function getBlockingStep(status) {
  return BLOCKING_STEPS[status] || 'None';
}

// Time of the latest workflow action; falls back to the account's last update.
function getLastUpdate(student, facts) {
  return (facts && facts.lastActionAt) || student.updatedAt;
}

module.exports = {
  BLOCKING_STEPS,
  NORMAL_STATUSES,
  ADVISING_STATUSES,
  WORKFLOW_STATUSES,
  BLOCKING_STEP_LIST,
  getWorkflowStatus,
  getBlockingStep,
  getLastUpdate,
};

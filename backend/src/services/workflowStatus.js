// Pure functions: student data + workflow facts in, status / blocking step / last update out.
//
// `facts` is built by services/workflowFacts.js from real data:
//   schedule:     { state: 'draft' | 'ready_for_review' | 'processed', updatedAt }   (StudentSchedule.status)
//   lastActionAt: Date of the latest workflow action
//
// Facts with NO data source yet (no model exists), already supported here so they work once added:
//   latestSwapRequest: { status: 'Open' | 'Completed' | 'Withdrawn' | 'Expired' }
//   pendingChangeRequests: number
//   extraHours: { decision: 'pending'|'approved'|'rejected', settlement: 'awaiting_payment_choice'|'paid'|'deferred' }
//   readyToProcess: boolean
//   (the 'reopened' schedule state is also not in the StudentSchedule enum yet)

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
  'Pending Approval': 'Coordinator must decide the extra-hours request',
  'Awaiting Payment Choice': 'Student must pay now or defer to the next installment',
  'Deferred to Next Installment': 'Advisor/Coordinator must process the schedule',
  'Ready to Process': 'Advisor/Coordinator must process the schedule',
  'Processed': 'None',
  'Reopened': 'Advisor/Coordinator must complete, validate and mark Ready for Student Review again',
};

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
  if (schedule.state === 'reopened') return 'Reopened';
  if (schedule.state === 'draft') return 'Draft';

  // schedule.state === 'ready_for_review'
  if (facts.pendingChangeRequests > 0) return 'Change Request Pending';
  const eh = facts.extraHours;
  if (eh && eh.decision === 'pending') return 'Pending Approval';
  if (eh && eh.decision === 'approved' && eh.settlement === 'awaiting_payment_choice') {
    return 'Awaiting Payment Choice';
  }
  if (eh && eh.settlement === 'deferred') return 'Deferred to Next Installment';
  if (facts.readyToProcess) return 'Ready to Process';
  return 'Ready for Student Review';
}

// `facts` omitted (undefined) = the caller has not loaded workflow data, so keep the old placeholder
// behaviour. Pass `{}` for "loaded, but this student has no workflow data".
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

module.exports = { getWorkflowStatus, getBlockingStep, getLastUpdate };
// Pure functions: student data (+ optional workflow facts) in, status out.
// `facts` will be filled from other members' models once they merge:
//   latestSwapRequest: { status: 'Open'|'Completed'|'Withdrawn'|'Expired' }
//   schedule: { state: 'draft'|'ready_for_review'|'processed'|'reopened' }
//   pendingChangeRequests: number
//   extraHours: { decision: 'pending'|'approved'|'rejected',
//                 settlement: 'awaiting_payment_choice'|'paid'|'deferred' }
//   readyToProcess: boolean
//   lastActionAt: Date

const BLOCKING_STEPS = {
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
    default: return 'Schedule Assigned';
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

function getWorkflowStatus(student, facts = {}) {
  return student.studentType === 'normal' ? getNormalStatus(facts) : getAdvisingStatus(facts);
}

function getBlockingStep(status) {
  return BLOCKING_STEPS[status] || 'None';
}

module.exports = { getWorkflowStatus, getBlockingStep };
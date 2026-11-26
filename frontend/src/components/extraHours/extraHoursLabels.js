// Owner: M2 - readable labels for extra-hours requests (reqs 83-87), shared by the extra-hours pages.
export const DECISION_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  cancelled: 'Cancelled',
};

export const SETTLEMENT_OPTION_LABELS = {
  pay_now: 'Pay now',
  defer: 'Next installment',
  none: 'Not chosen',
};

export const SETTLEMENT_STATUS_LABELS = {
  not_due: 'Not due (awaiting decision)',
  unpaid: 'Unpaid',
  paid: 'Paid',
  deferred: 'Deferred',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
};

export const egp = (n) => `EGP ${Number(n || 0).toLocaleString('en-US')}`;

export const formatDate = (value) =>
  value
    ? new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';

export const optionLabel = (option) => SETTLEMENT_OPTION_LABELS[option || 'none'];

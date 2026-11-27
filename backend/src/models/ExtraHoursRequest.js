const mongoose = require('mongoose');

// Owner: M2 | Sprint 2 - an advisor's request for extra credit hours for an advising student (req 83).
// The coordinator approves or rejects it (reqs 84-87). Approval only makes it PAYABLE: the hours are
// active only after the student pays (M8, req 91) or defers to the next installment (M3, req 92).
// PaymentTransaction.request and DeferredCharge.request point to this model.

// Request lifecycle. 'pending' -> 'approved' | 'rejected' (87). 'withdrawn' (96, by the requesting advisor while pending) and 'cancelled' (102, by a coordinator or administrator).
const STATUSES = ['pending', 'approved', 'rejected', 'withdrawn', 'cancelled'];

// How the student settles an approved request (chosen by the student, reqs 88, 90, 92).
const SETTLEMENT_OPTIONS = ['pay_now', 'defer'];

// Money side of the request:
//   not_due   - not approved yet, nothing to pay
//   unpaid    - approved and waiting for the student to pay or defer
//   paid      - paid by wallet or gateway (M8, req 91)          -> hours active
//   deferred  - added to the next installment (M3, req 92)       -> hours active
//   refunded  - a paid amount was returned to the wallet (M8, req 102)
//   cancelled - an unpaid / deferred amount was cancelled (req 102)
const SETTLEMENT_STATUSES = ['not_due', 'unpaid', 'paid', 'deferred', 'refunded', 'cancelled'];
const ACTIVE_SETTLEMENT_STATUSES = ['paid', 'deferred'];

const requestedCourseSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    // Copied when the request is made, so the request still reads correctly if the catalogue changes.
    code: { type: String, required: true },
    name: { type: String, required: true },
    creditHours: { type: Number, required: true, min: 1 }, // the course's credit hours
    hours: { type: Number, required: true, min: 1 }, // extra hours requested for this course (1..creditHours)
    repeated: { type: Boolean, required: true }, // the student attempted this course before
    pricePerHour: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 }, // hours x pricePerHour
  },
  { _id: false }
);

const extraHoursRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who requested it
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },

    courses: {
      type: [requestedCourseSchema],
      validate: { validator: (v) => v.length > 0, message: 'Select at least one course' },
    },
    hours: { type: Number, required: true, min: [1, 'At least one extra hour must be requested'] }, // sum of courses[].hours
    amount: { type: Number, required: true, min: [0, 'Amount cannot be negative'] },
    currency: { type: String, default: 'EGP' },
    reason: { type: String, required: [true, 'A reason is required'], trim: true, maxlength: 1000 },

    // The allowance the rules were checked against when the request was made (req 83).
    // Shown to the coordinator as the eligibility checks (req 84).
    allowance: {
      standard: Number, // allowance for the semester
      allowed: Number, // after the probation reduction
      isProbation: Boolean,
      alreadyRequested: Number, // extra hours of earlier requests this term that still counted
      maxTotal: Number, // allowed + extra may never exceed this
      maxExtra: Number, // the most extra hours this student could get this term
      // Graduating within one year: the missing courses fit in one Winter, one Spring and one Summer term.
      graduatingWithinYear: Boolean,
      remainingHours: Number, // hours still missing from the degree (only 4 electives count)
      neededElectives: Number, // electives still needed out of the 4
    },

    status: { type: String, enum: STATUSES, default: 'pending', required: true },

    // Coordinator decision (req 87).
    decisionNote: { type: String, trim: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },

    // Settlement (reqs 88-94, 102). Set by M3 and M8, never by the coordinator decision.
    settlementOption: { type: String, enum: [...SETTLEMENT_OPTIONS, null], default: null },
    settlementStatus: { type: String, enum: SETTLEMENT_STATUSES, default: 'not_due', required: true },
    settledAt: { type: Date },

    withdrawnAt: { type: Date }, // req 96

    // Req 102: a Coordinator or Administrator cancels an approved request so its charge can be reversed.
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancellationReason: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

// True when the hours count toward the student's allowance: approved and paid or deferred.
// A cancelled request (req 102) never counts, even while its refund is still waiting.
extraHoursRequestSchema.virtual('hoursActive').get(function () {
  return this.status === 'approved' && ACTIVE_SETTLEMENT_STATUSES.includes(this.settlementStatus);
});
extraHoursRequestSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

extraHoursRequestSchema.index({ student: 1, term: 1, status: 1 });
extraHoursRequestSchema.index({ status: 1, createdAt: -1 }); // coordinator list (req 84)
extraHoursRequestSchema.index({ advisor: 1, createdAt: -1 });

// Only one pending request per student per term, so the coordinator never sees two at once.
extraHoursRequestSchema.index(
  { student: 1, term: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

const ExtraHoursRequest = mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);
ExtraHoursRequest.STATUSES = STATUSES;
ExtraHoursRequest.SETTLEMENT_OPTIONS = SETTLEMENT_OPTIONS;
ExtraHoursRequest.SETTLEMENT_STATUSES = SETTLEMENT_STATUSES;
ExtraHoursRequest.ACTIVE_SETTLEMENT_STATUSES = ACTIVE_SETTLEMENT_STATUSES;

module.exports = ExtraHoursRequest;

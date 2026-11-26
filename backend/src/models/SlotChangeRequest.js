const mongoose = require('mongoose');

// Owner: M9 | Requirements 40, 41, 42.
// Used by M5 (list / search / filter, reqs 43-45 - see services/slotChangeReview.adapter.js)
// and by M7 (details, compare, approve/reject, reqs 46-48).
//
// An advising student asks to change ONE lecture / tutorial / lab slot of their completed schedule
// (StudentSchedule, studentType 'advising', status 'ready_for_review'). The advisor or coordinator then
// approves it (picking the exact replacement slot) or rejects it, or the student withdraws it while Pending.
// Stored in lowercase like the other request models (ExtraHoursRequest, MandatoryRemovalRequest) and like
// M1's schedule-lifecycle check, which counts { status: 'pending' }. `lowercase: true` below means
// 'Pending' and 'pending' are treated the same when saving AND when filtering. The screens show the labels.
const STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'];
const STATUS_LABELS = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

// A copy of a slot, same shape as the slots inside StudentSchedule.entries[].slots.
// slotId is the _id of that slot inside the student's schedule entry (StudentSchedule slots carry no offering id).
const slotSnapshotSchema = new mongoose.Schema(
  {
    slotId: { type: mongoose.Schema.Types.ObjectId, required: true },
    // _id of the matching slot inside Offering.slots (capacity, clashes). Empty if no matching offering slot was found.
    offeringSlotId: { type: mongoose.Schema.Types.ObjectId },
    type: { type: String, enum: SLOT_TYPES, required: true },
    groupNumber: Number,
    day: String,
    startTime: String,
    endTime: String,
    location: String,
  },
  { _id: false }
);

const slotChangeRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentSchedule', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true }, // for the advising-deadline check
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    // Optional: a StudentSchedule entry only stores the course, so the offering is looked up from course + term
    // when the request is created (and left empty if there is none).
    offering: { type: mongoose.Schema.Types.ObjectId, ref: 'Offering' },
    componentType: { type: String, enum: SLOT_TYPES, required: true },

    currentSlot: { type: slotSnapshotSchema, required: true }, // the slot the student wants to leave
    preferenceNote: { type: String, trim: true, maxlength: 500, default: '' }, // optional, e.g. a preferred group or day

    status: { type: String, enum: STATUSES, lowercase: true, trim: true, default: 'pending', required: true },

    // Filled in when the request is answered
    replacementSlot: { type: slotSnapshotSchema }, // set when Approved
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
    respondedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    respondedAt: Date,
    withdrawnAt: Date,
  },
  { timestamps: true } // createdAt = submission date (M5's submittedAt)
);

// One Pending request per slot: a student cannot file the same change twice.
slotChangeRequestSchema.index(
  { student: 1, schedule: 1, 'currentSlot.slotId': 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
slotChangeRequestSchema.index({ student: 1, createdAt: -1 }); // "my requests" (req 41) and the review list

// (No next() on purpose: a hook without it works in every Mongoose version.)
slotChangeRequestSchema.pre('validate', function () {
  if (this.currentSlot && this.currentSlot.type !== this.componentType) {
    this.invalidate('currentSlot', 'The current slot must be of the requested component type');
  }
  if (this.status === 'approved') {
    if (!this.replacementSlot) {
      this.invalidate('replacementSlot', 'An approved request needs its replacement slot');
    } else if (this.replacementSlot.type !== this.componentType) {
      this.invalidate('replacementSlot', 'The replacement slot must be of the same component type');
    }
  }
});

slotChangeRequestSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const SlotChangeRequest = mongoose.model('SlotChangeRequest', slotChangeRequestSchema);
SlotChangeRequest.STATUSES = STATUSES;
SlotChangeRequest.STATUS_LABELS = STATUS_LABELS;
SlotChangeRequest.SLOT_TYPES = SLOT_TYPES;

module.exports = SlotChangeRequest;

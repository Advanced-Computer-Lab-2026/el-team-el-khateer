// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// One document = one office-hour slot published by an advisor.
// Life of a slot: open -> booked -> attended / no_show
//                 open or booked -> cancelled (by the advisor)
//                 booked -> open again (the student cancels, so someone else can book it)
const mongoose = require('mongoose');

const STATUSES = ['open', 'booked', 'cancelled', 'attended', 'no_show'];
const TOPICS = ['schedule_review', 'extra_hours', 'graduation_plan', 'probation', 'other'];
const MODES = ['in_person', 'online'];

const MIN_MINUTES = 10;
const MAX_MINUTES = 120;

// A student who booked this slot and then cancelled (kept so the coordinator's numbers stay honest)
const cancellationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    cancelledAt: { type: Date, default: Date.now },
    reason: { type: String, trim: true, maxlength: 300 },
    // What the cancelled meeting was about (the slot itself forgets it when it goes back to open)
    topic: { type: String, enum: TOPICS },
    studentNote: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false }
);

const advisingSlotSchema = new mongoose.Schema(
  {
    // ---- Published by the advisor ----
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    startsAt: { type: Date, required: [true, 'Start time is required'] },
    endsAt: { type: Date, required: [true, 'End time is required'] },
    mode: { type: String, enum: MODES, default: 'in_person' },
    location: {
      type: String,
      trim: true,
      required: [true, 'Room or meeting link is required'],
      maxlength: [200, 'Location is too long'],
    },
    status: { type: String, enum: STATUSES, default: 'open' },

    // ---- Filled when a student books ----
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    topic: { type: String, enum: TOPICS },
    studentNote: { type: String, trim: true, maxlength: [500, 'Note is too long (max 500 characters)'] },
    bookedAt: { type: Date },

    // ---- Students who booked then cancelled (slot went back to open) ----
    cancellations: { type: [cancellationSchema], default: [] },

    // ---- Filled when the ADVISOR cancels the whole slot ----
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true, maxlength: [300, 'Reason is too long'] },

    // ---- Filled after the meeting ----
    privateNotes: { type: String, trim: true, maxlength: [2000, 'Notes are too long'] },   // advisor (and coordinator) only
    studentSummary: { type: String, trim: true, maxlength: [2000, 'Summary is too long'] }, // shown to the student
    outcomeAt: { type: Date },

    // ---- Set only by the demo seed (seedOfficeHours.js), so a re-run removes just its own slots ----
    demo: { type: Boolean, select: false },
  },
  { timestamps: true }
);

// Advisor's calendar ("my slots this week") and the overlap check
advisingSlotSchema.index({ advisor: 1, startsAt: 1 });
// Student's "my meetings" and the "only one upcoming booking" check
advisingSlotSchema.index({ student: 1, status: 1, startsAt: 1 });

advisingSlotSchema.pre('validate', function (next) {
  if (this.startsAt && this.endsAt) {
    const minutes = (this.endsAt - this.startsAt) / 60000;
    if (minutes <= 0) this.invalidate('endsAt', 'End time must be after start time');
    else if (minutes < MIN_MINUTES || minutes > MAX_MINUTES) {
      this.invalidate('endsAt', `A slot must be between ${MIN_MINUTES} and ${MAX_MINUTES} minutes`);
    }
  }
  // A booked or finished meeting must belong to a student
  if (['booked', 'attended', 'no_show'].includes(this.status) && !this.student) {
    this.invalidate('student', 'A booked meeting must have a student');
  }
  next();
});

advisingSlotSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const AdvisingSlot = mongoose.model('AdvisingSlot', advisingSlotSchema);
module.exports = AdvisingSlot;
module.exports.STATUSES = STATUSES;
module.exports.TOPICS = TOPICS;
module.exports.MODES = MODES;
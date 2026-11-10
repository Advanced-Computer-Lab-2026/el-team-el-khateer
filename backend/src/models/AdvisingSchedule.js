const mongoose = require('mongoose');

// Owner: M8 | Sprint 2 - the draft/processed schedule of an advising student.
// One schedule per student per term. Reopening a processed schedule returns it to 'draft'.
const STATUSES = ['draft', 'ready_for_review', 'processed'];

const slotSchema = new mongoose.Schema(
  {
    slotId: { type: mongoose.Schema.Types.ObjectId, required: true }, // _id of the slot inside Offering.slots
    type: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
    groupNumber: Number,
    day: String,
    startTime: String,
    endTime: String,
    location: String, // copied from the offering's room
  },
  { _id: false }
);

const courseSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    offering: { type: mongoose.Schema.Types.ObjectId, ref: 'Offering', required: true },
    mandatory: { type: Boolean, default: false },
    extraHours: { type: Boolean, default: false }, // counts as extra hours (needs approval)
    slots: [slotSchema],
  },
  { _id: false }
);

const advisingScheduleSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
    status: { type: String, enum: STATUSES, default: 'draft', required: true },
    version: { type: Number, default: 1 }, // bump on every change so two edits cannot overwrite each other
    courses: [courseSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    readyAt: Date,
    processedAt: Date,
  },
  { timestamps: true }
);

advisingScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

const AdvisingSchedule = mongoose.model('AdvisingSchedule', advisingScheduleSchema);
AdvisingSchedule.STATUSES = STATUSES;

module.exports = AdvisingSchedule;
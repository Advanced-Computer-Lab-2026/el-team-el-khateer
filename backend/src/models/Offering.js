const mongoose = require('mongoose');

// Owner: M7 - requirements 22, 23, 25, 26, 27.
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const MAJORS = ['CS', 'DMET'];
const STATUSES = ['draft', 'published'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // "08:30"

const slotSchema = new mongoose.Schema(
  {
    type: { type: String, enum: SLOT_TYPES, required: [true, 'Slot type is required'] },
    groupNumber: { type: Number, required: [true, 'Group number is required'], min: [1, 'Group number must be at least 1'] },
    day: { type: String, enum: DAYS, required: [true, 'Day is required'] },
    startTime: { type: String, required: [true, 'Start time is required'], match: [TIME, 'Start time must look like 08:30'] },
    endTime: { type: String, required: [true, 'End time is required'], match: [TIME, 'End time must look like 10:00'] },
    room: { type: String, required: [true, 'Room is required'], trim: true },
    maxCapacity: { type: Number, required: [true, 'Maximum capacity is required'], min: [1, 'Capacity must be at least 1'] },
    // Other members' schedule code updates this. Never typed in by the admin.
    assignedCount: { type: Number, default: 0, min: [0, 'Assigned count cannot be negative'] },
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Calculated by the system, never stored (so it can never be out of date).
slotSchema.virtual('remainingCapacity').get(function () {
  return this.maxCapacity - this.assignedCount;
});

slotSchema.pre('validate', function (next) {
  if (this.startTime && this.endTime && TIME.test(this.startTime) && TIME.test(this.endTime)) {
    if (this.startTime >= this.endTime) this.invalidate('endTime', 'End time must be after start time');
  }
  if (this.assignedCount > this.maxCapacity) {
    this.invalidate('maxCapacity', 'Capacity cannot be lower than the number of assigned students');
  }
  next();
});

const offeringSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: [true, 'Course is required'] },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: [true, 'Term is required'] },
    instructors: [{ type: String, trim: true }],
    eligibleGroups: {
      type: [
        {
          _id: false,
          major: { type: String, enum: MAJORS, required: true },
          semester: { type: Number, required: true, min: 1, max: 10 },
        },
      ],
      validate: { validator: (v) => v.length > 0, message: 'Select at least one eligible major/semester group' },
    },
    status: { type: String, enum: STATUSES, default: 'draft' }, // req 27
    slots: [slotSchema],
  },
  { timestamps: true }
);

// A course can only be offered once per term.
offeringSchema.index({ course: 1, term: 1 }, { unique: true });

// Group numbers must be unique within the same slot type (e.g. only one Lecture group 1).
offeringSchema.pre('validate', function (next) {
  const seen = new Set();
  for (const s of this.slots) {
    const key = `${s.type}-${s.groupNumber}`;
    if (seen.has(key)) {
      this.invalidate('slots', `Duplicate group number: ${s.type} group ${s.groupNumber}`);
      break;
    }
    seen.add(key);
  }
  next();
});

offeringSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

module.exports = mongoose.model('Offering', offeringSchema);
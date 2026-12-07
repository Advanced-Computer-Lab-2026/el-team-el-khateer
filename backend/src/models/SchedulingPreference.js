const mongoose = require('mongoose');

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// The kinds of preference a student can rank against each other.
const CATEGORIES = [
  'desiredDaysOff',
  'preferredDays',
  'avoidedDays',
  'preferredTimeRanges',
  'avoidedTimeRanges',
  'preferredGroups',
];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // HH:MM, 24-hour

const timeRangeSchema = new mongoose.Schema(
  {
    start: { type: String, required: true, match: TIME },
    end: { type: String, required: true, match: TIME },
  },
  { _id: false }
);

const schedulingPreferenceSchema = new mongoose.Schema(
  {
    // One preference record per advising student (req 57: submit or update).
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    preferredDays: [{ type: String, enum: DAYS }],
    avoidedDays: [{ type: String, enum: DAYS }],
    desiredDaysOff: [{ type: String, enum: DAYS }],
    preferredTimeRanges: [timeRangeSchema],
    avoidedTimeRanges: [timeRangeSchema],
    preferredGroups: [{ type: String, trim: true }],
    note: { type: String, trim: true, maxlength: 500, default: '' },
    // Highest priority first.
    priorityOrder: [{ type: String, enum: CATEGORIES }],
    // SchedulePal (M2): what the student typed, shown to the advisor as "Student's own words" (req 58).
    originalText: { type: String, trim: true, maxlength: 500, default: '' },
    // true when the form was filled by SchedulePal (the student may still have edited it before saving).
    parsedByAI: { type: Boolean, default: false },
  },
  { timestamps: true } // updatedAt is the "last update time" that req 58 shows
);

const SchedulingPreference = mongoose.model('SchedulingPreference', schedulingPreferenceSchema);
SchedulingPreference.DAYS = DAYS;
SchedulingPreference.CATEGORIES = CATEGORIES;

module.exports = SchedulingPreference;
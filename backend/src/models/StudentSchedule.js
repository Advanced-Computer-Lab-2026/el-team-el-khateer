const mongoose = require('mongoose');

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// The 5 fixed teaching slots of a day. Every lecture / tutorial / lab takes exactly one of them.
const TIME_SLOTS = [
  { slot: 1, startTime: '08:15', endTime: '09:45' },
  { slot: 2, startTime: '10:00', endTime: '11:30' },
  { slot: 3, startTime: '11:45', endTime: '13:15' },
  { slot: 4, startTime: '13:45', endTime: '15:15' },
  { slot: 5, startTime: '15:45', endTime: '17:15' },
];

const studentScheduleSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    studentType: {
      type: String,
      enum: ['normal', 'advising'],
      required: true,
    },
    term: {
      type: String,
      required: true, // e.g. 'Winter 2026'
    },
    status: {
      type: String,
      enum: ['draft', 'ready_for_review', 'processed'],
      required: true,
      default: 'processed',
    },
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StandardGroup', // TODO: Verify model name once the teammate's model exists
    },
    entries: [
      {
        course: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Course', // TODO: Verify model name once the teammate's model exists
        },
        slots: [
          {
            type: {
              type: String,
              enum: ['lecture', 'tutorial', 'lab'],
            },
            day: {
              type: String,
              enum: DAYS,
            },
            startTime: String,
            endTime: String,
            location: String,
          },
        ],
      },
    ],
  },
  { timestamps: true }
);

// Unique index on student + term
studentScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

// Every slot must sit exactly in one of the fixed time slots
studentScheduleSchema.pre('validate', function (next) {
  for (const entry of this.entries || []) {
    for (const s of entry.slots || []) {
      const fits = TIME_SLOTS.some((t) => t.startTime === s.startTime && t.endTime === s.endTime);
      if (!fits) {
        return next(new Error(`${s.startTime}-${s.endTime} is not one of the fixed time slots`));
      }
    }
  }
  next();
});

// Pre-validate check for the group rule
studentScheduleSchema.pre('validate', function (next) {
  if (this.studentType === 'normal') {
    if (!this.group) {
      return next(new Error('Group is required for normal students.'));
    }
  } else if (this.studentType === 'advising') {
    if (this.group) {
      return next(new Error('Group is not allowed for advising students.'));
    }
  }
  next();
});

const StudentSchedule = mongoose.model('StudentSchedule', studentScheduleSchema);
StudentSchedule.DAYS = DAYS;
StudentSchedule.TIME_SLOTS = TIME_SLOTS;

module.exports = StudentSchedule;

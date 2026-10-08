const mongoose = require('mongoose');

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
            day: String,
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

module.exports = mongoose.model('StudentSchedule', studentScheduleSchema);

const mongoose = require('mongoose');

// Owner: Reem | Sprint 3 feature: Quiz Calendar
// The coordinator enters a quiz once for a course in a term. It is NOT copied to every student:
// a student's quiz calendar is worked out on read from the courses in their processed schedule
// (services/quizAudience.js), so a student who joins or leaves the course later is always correct.
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // "08:15"
const DATE = /^\d{4}-\d{2}-\d{2}$/; // "2026-12-20" (a university-timezone date, no time part)
const STATUSES = ['scheduled', 'cancelled'];

const quizSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: [true, 'Course is required'] },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: [true, 'Term is required'] },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [80, 'Title must be at most 80 characters'],
    }, // e.g. "Quiz 2"
    // Date and times are kept as the university's local date and clock times (Africa/Cairo),
    // the same way slots are stored, so they never shift with the server's or browser's timezone.
    date: { type: String, required: [true, 'Date is required'], match: [DATE, 'Date must look like 2026-12-20'] },
    startTime: { type: String, required: [true, 'Start time is required'], match: [TIME, 'Start time must look like 08:15'] },
    endTime: { type: String, required: [true, 'End time is required'], match: [TIME, 'End time must look like 09:00'] },
    room: {
      type: String,
      required: [true, 'Room is required'],
      trim: true,
      maxlength: [120, 'Room must be at most 120 characters'],
    }, // one room, or several: "C7.201, C7.203"
    notes: { type: String, trim: true, maxlength: [500, 'Notes must be at most 500 characters'], default: '' },

    status: { type: String, enum: STATUSES, default: 'scheduled' },
    cancelReason: { type: String, trim: true, maxlength: [300, 'Reason must be at most 300 characters'] },
    cancelledAt: Date,

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

quizSchema.index({ term: 1, course: 1, date: 1 });
quizSchema.index({ term: 1, date: 1, startTime: 1 });

quizSchema.pre('validate', function (next) {
  if (this.startTime && this.endTime && TIME.test(this.startTime) && TIME.test(this.endTime)) {
    if (this.startTime >= this.endTime) this.invalidate('endTime', 'End time must be after start time');
  }
  if (this.date && DATE.test(this.date)) {
    const [y, m, d] = this.date.split('-').map(Number);
    const day = new Date(Date.UTC(y, m - 1, d));
    if (day.getUTCFullYear() !== y || day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d) {
      this.invalidate('date', 'This date does not exist');
    } else if (day.getUTCDay() === 5) {
      this.invalidate('date', 'Quizzes cannot be on a Friday');
    }
  }
  next();
});

quizSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const Quiz = mongoose.model('Quiz', quizSchema);
Quiz.STATUSES = STATUSES;
Quiz.TIME = TIME;
Quiz.DATE = DATE;

module.exports = Quiz;

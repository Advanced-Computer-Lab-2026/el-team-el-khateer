const mongoose = require('mongoose');

// Owner: Reem | Sprint 3 feature: Quiz Clash Response
// ONE document per clash: a pair of quizzes of the same term that overlap in time.
// Every student who reports it is added to `reports`, and the coordinator answers the clash once.
// The answer applies to EVERY student taking both courses, whether they reported it or not.
const STATUSES = ['open', 'resolved'];
const DECISIONS = ['makeup', 'no_change'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const reportSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, trim: true, maxlength: [300, 'Message must be at most 300 characters'], default: '' },
    reportedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

// The makeup session students affected by the clash attend INSTEAD of `quiz`.
const makeupSchema = new mongoose.Schema(
  {
    quiz: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true }, // the quiz that is moved for them
    date: { type: String, required: true, match: [DATE, 'Date must look like 2026-12-20'] },
    startTime: { type: String, required: true, match: [TIME, 'Start time must look like 08:15'] },
    endTime: { type: String, required: true, match: [TIME, 'End time must look like 09:00'] },
    room: { type: String, required: true, trim: true, maxlength: [120, 'Room must be at most 120 characters'] },
  },
  { _id: false }
);

const quizClashSchema = new mongoose.Schema(
  {
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
    quizzes: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Quiz' }],
      validate: { validator: (v) => v.length === 2, message: 'A clash is between exactly two quizzes' },
    },
    key: { type: String, required: true, unique: true }, // the two quiz ids, sorted and joined: one clash, one document
    reports: [reportSchema],

    status: { type: String, enum: STATUSES, default: 'open' },
    decision: { type: String, enum: DECISIONS },
    makeup: makeupSchema, // only when decision = 'makeup'
    note: { type: String, trim: true, maxlength: [500, 'Note must be at most 500 characters'], default: '' }, // shown to students
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: Date,
    notifiedCount: { type: Number, default: 0 }, // how many students got the decision
  },
  { timestamps: true }
);

quizClashSchema.index({ status: 1, updatedAt: -1 });
quizClashSchema.index({ 'reports.student': 1 });

quizClashSchema.pre('validate', function (next) {
  if (this.decision === 'makeup' && !this.makeup) this.invalidate('makeup', 'A makeup needs a date, time and room');
  if (this.decision === 'no_change' && !this.note) this.invalidate('note', 'Give students a reason when nothing changes');
  const m = this.makeup;
  if (m && TIME.test(m.startTime || '') && TIME.test(m.endTime || '') && m.startTime >= m.endTime) {
    this.invalidate('makeup.endTime', 'Makeup end time must be after start time');
  }
  next();
});

quizClashSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const QuizClash = mongoose.model('QuizClash', quizClashSchema);
QuizClash.keyOf = (a, b) => [String(a), String(b)].sort().join('_');
QuizClash.STATUSES = STATUSES;
QuizClash.DECISIONS = DECISIONS;

module.exports = QuizClash;

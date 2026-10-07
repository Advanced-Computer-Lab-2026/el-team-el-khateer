const mongoose = require('mongoose');

// Owner: M6 - requirements 16, 17. Other features reference a term by its _id.
const SEASONS = ['Winter', 'Spring', 'Summer'];

const termSchema = new mongoose.Schema(
  {
    academicYear: {
      type: String,
      required: [true, 'Academic year is required'],
      trim: true,
      match: [/^\d{4}-\d{4}$/, 'Academic year must look like 2026-2027'],
    },
    season: { type: String, enum: SEASONS, required: [true, 'Season is required'] },

    termStart: { type: Date, required: [true, 'Term start date is required'] },
    termEnd: { type: Date, required: [true, 'Term end date is required'] },
    teachingStart: { type: Date, required: [true, 'Teaching start date is required'] },
    teachingEnd: { type: Date, required: [true, 'Teaching end date is required'] },

    // Affected actions are blocked after these (see services/termDeadlines.js).
    advisingDeadline: { type: Date, required: [true, 'Advising deadline is required'] },
    swapDeadline: { type: Date, required: [true, 'Schedule-swap deadline is required'] }, // normal-student whole-schedule swap
  },
  { timestamps: true }
);

// One term per academic year + season.
termSchema.index({ academicYear: 1, season: 1 }, { unique: true });

// The dates must make sense together.
termSchema.pre('validate', function (next) {
  const t = this;
  const hasAll = ['termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline']
    .every((f) => t[f] instanceof Date);

  if (t.academicYear && /^\d{4}-\d{4}$/.test(t.academicYear)) {
    const [from, to] = t.academicYear.split('-').map(Number);
    if (to !== from + 1) t.invalidate('academicYear', 'Academic year must span two consecutive years, e.g. 2026-2027');
  }

  if (hasAll) {
    if (t.termStart >= t.termEnd) t.invalidate('termEnd', 'Term end must be after term start');
    if (t.teachingStart >= t.teachingEnd) t.invalidate('teachingEnd', 'Teaching end must be after teaching start');
    if (t.teachingStart < t.termStart || t.teachingEnd > t.termEnd) {
      t.invalidate('teachingStart', 'Teaching dates must fall inside the term dates');
    }
    if (t.advisingDeadline < t.termStart || t.advisingDeadline > t.termEnd) {
      t.invalidate('advisingDeadline', 'Advising deadline must fall inside the term dates');
    }
    if (t.swapDeadline < t.termStart || t.swapDeadline > t.termEnd) {
      t.invalidate('swapDeadline', 'Schedule-swap deadline must fall inside the term dates');
    }
  }
  next();
});

termSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Term', termSchema);

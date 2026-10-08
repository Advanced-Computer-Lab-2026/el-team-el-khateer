const mongoose = require('mongoose');

// Owner: M8 | Reqs 28, 29, 30
// A standard group = one major + semester + study group in a term, with its template.
// StudentSchedule.group (M9) points here. The model name must stay exactly 'StandardGroup'.

const slotSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['lecture', 'tutorial', 'lab'] },
    day: String,
    startTime: String,
    endTime: String,
    location: String,
  },
  { _id: false }
);

// Same shape as StudentSchedule.entries, so a template can be copied straight into a student's schedule.
const entrySchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    slots: [slotSchema],
  },
  { _id: false }
);

const standardGroupSchema = new mongoose.Schema(
  {
    term: { type: String, required: true, trim: true }, // same format as StudentSchedule.term, e.g. 'Winter 2026'
    major: { type: String, enum: ['CS', 'DMET'], required: true },
    semester: { type: Number, min: 1, required: true },
    studyGroup: { type: String, required: true, trim: true }, // e.g. '1-A'
    entries: [entrySchema],
    // A group's schedule is only given to students once the template is published.
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// One template per major + semester + study group + term.
standardGroupSchema.index({ term: 1, major: 1, semester: 1, studyGroup: 1 }, { unique: true });

module.exports = mongoose.model('StandardGroup', standardGroupSchema);
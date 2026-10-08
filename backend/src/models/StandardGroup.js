const mongoose = require('mongoose');

// Owner: M8 | Reqs 28, 29, 30
// A standard group = one major + semester + study group in a term, with its template.
// StudentSchedule.group (M9) points here. The model name must stay exactly 'StandardGroup'.

// One course in the template: which offering, and which of its slots were chosen.
const entrySchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    offering: { type: mongoose.Schema.Types.ObjectId, ref: 'Offering', required: true },
    // _ids of the chosen slots inside offering.slots (M7's slot subdocuments).
    slotIds: [{ type: mongoose.Schema.Types.ObjectId }],
  },
  { _id: false }
);

const standardGroupSchema = new mongoose.Schema(
  {
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true }, // same Term as the offerings
    major: { type: String, enum: ['CS', 'DMET'], required: true },
    semester: { type: Number, min: 1, max: 10, required: true },
    studyGroup: { type: String, required: true, trim: true }, // e.g. '1-A'
    entries: [entrySchema],
    // Req 30 only builds student schedules from a published template.
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// One template per term + major + semester + study group.
standardGroupSchema.index({ term: 1, major: 1, semester: 1, studyGroup: 1 }, { unique: true });

module.exports = mongoose.model('StandardGroup', standardGroupSchema);
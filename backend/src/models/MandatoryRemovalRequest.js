const mongoose = require('mongoose');

// Owner: M10 | Sprint 2 - an advisor's request to remove a mandatory course (req 64).
// The coordinator lists, searches and filters them (reqs 65-67), opens one (68) and approves or
// rejects it with a note (69). Approval removes the course from the student's mandatory list.

// Why the course should not be mandatory.
//   Incorrect designation - the student can still sit a makeup, so the course is not failed yet:
//     first_makeup  - failed the term exam and has not sat the first makeup (always available)
//     second_makeup - failed the first makeup and has not sat the second one (only with 1-2 failed courses)
//   Deferral - the course is moved to a later term:
//     over_157_hours  - the student completed more than 157 credit hours
//     restricted_pair - taking it would put a restricted pair of CS, Math or Physics courses in one term
const REASON_TYPES = ['first_makeup', 'second_makeup', 'over_157_hours', 'restricted_pair'];
const CATEGORY_OF = {
  first_makeup: 'incorrect_designation',
  second_makeup: 'incorrect_designation',
  over_157_hours: 'deferral',
  restricted_pair: 'deferral',
};
const STATUSES = ['pending', 'approved', 'rejected'];

const mandatoryRemovalRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who requested it
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'AdvisingSchedule' }, // the draft it was asked from

    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    // Copied when the request is made, so search (req 66) and the details page read correctly later.
    courseCode: { type: String, required: true },
    courseName: { type: String, required: true },
    mandatoryReason: { type: String, enum: ['failed', 'unattended'], required: true },

    reasonType: { type: String, enum: REASON_TYPES, required: [true, 'Select a removal reason'] },
    category: { type: String, enum: ['incorrect_designation', 'deferral'], required: true },
    // Only for restricted_pair: the other course of the pair.
    pairedCourse: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
    pairedCourseCode: { type: String },
    note: {
      type: String,
      required: [true, 'Explain the reason for the removal'],
      trim: true,
      maxlength: [1000, 'The reason can be at most 1000 characters'],
    },

    // The facts the system checked when the request was made, shown to the coordinator (req 68).
    evidence: {
      finalGrade: String,
      firstMakeupGrade: String,
      secondMakeupGrade: String,
      failedCourses: Number, // currently failed courses (second makeup needs 1 or 2)
      completedHours: Number, // passed credit hours (deferral needs more than 157)
    },

    status: { type: String, enum: STATUSES, default: 'pending', required: true },

    // Coordinator decision (req 69).
    responseNote: { type: String, trim: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

mandatoryRemovalRequestSchema.pre('validate', function setCategory(next) {
  if (this.reasonType) this.category = CATEGORY_OF[this.reasonType];
  next();
});

mandatoryRemovalRequestSchema.index({ status: 1, createdAt: -1 }); // coordinator list (req 65)
mandatoryRemovalRequestSchema.index({ advisor: 1, createdAt: -1 }); // filter by advisor (req 67)
mandatoryRemovalRequestSchema.index({ student: 1, term: 1 });

// Only one pending request per student, course and term.
mandatoryRemovalRequestSchema.index(
  { student: 1, course: 1, term: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

const MandatoryRemovalRequest = mongoose.model('MandatoryRemovalRequest', mandatoryRemovalRequestSchema);
MandatoryRemovalRequest.REASON_TYPES = REASON_TYPES;
MandatoryRemovalRequest.CATEGORY_OF = CATEGORY_OF;
MandatoryRemovalRequest.STATUSES = STATUSES;

module.exports = MandatoryRemovalRequest;

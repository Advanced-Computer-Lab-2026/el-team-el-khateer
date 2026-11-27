const mongoose = require('mongoose');

// Owner: M10 | Sprint 2 - requirements 103-106. An advisor builds a graduation plan for one of their
// advising students: every remaining course is placed in a coming Winter, Spring or Summer term (103).
// The advisor can update or delete the plan while it is a draft (104, 105) and save an unfinished plan
// as a private draft that only the advisor who created it can see (106).
// M3 submits it to the coordinator (107), M4 accepts or rejects it (110-113), and the student sees an
// accepted plan (M3, 114). A rejected plan goes back to the advisor as a private draft (113).
// The placement rules (offering seasons, prerequisite order, term hour limits) live in
// services/graduationPlanValidator.js, not here.
// Status 'rejected' means "returned to its advisor": it is private and editable like a draft, keeps the
// Coordinator's note, and goes back to 'submitted' when the advisor resubmits it.

// 'draft' -> 'submitted' -> 'accepted' | 'rejected'
const STATUSES = ['draft', 'submitted', 'accepted', 'rejected'];
// The advisor can still change or delete the plan (104, 105). A rejected plan returns to the advisor
// as a private draft that can be corrected and resubmitted (113).
const EDITABLE_STATUSES = ['draft', 'rejected'];
// Visible only to the advisor who created it, not to the coordinator, student or other advisors (106).
const PRIVATE_STATUSES = ['draft', 'rejected'];
const SEASONS = ['Winter', 'Spring', 'Summer'];

// One course placed in a term. Copied when the plan is saved, so the plan still reads correctly
// if the catalogue changes.
const plannedCourseSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

// One term of the plan, e.g. Spring 2026-2027. Stored by season + academic year (same format as
// Term) because future terms may not have been created by the admin yet.
const termAssignmentSchema = new mongoose.Schema(
  {
    season: { type: String, enum: SEASONS, required: [true, 'Season is required'] },
    academicYear: {
      type: String,
      required: [true, 'Academic year is required'],
      trim: true,
      match: [/^\d{4}-\d{4}$/, 'Academic year must look like 2026-2027'],
    },
    courses: [plannedCourseSchema],
  },
  { _id: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Total credit hours of the term (calculated, never stored).
termAssignmentSchema.virtual('totalHours').get(function () {
  return (this.courses || []).reduce((sum, c) => sum + (c.creditHours || 0), 0);
});

// One step in the life of the plan: the advisor submitted it, or the Coordinator accepted / rejected it.
const historyEntrySchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['submitted', 'accepted', 'rejected'], required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: false }
);

const graduationPlanSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who created it (106)

    status: { type: String, enum: STATUSES, default: 'draft', required: true },

    terms: [termAssignmentSchema],

    // An approved exit exam covers the student's one remaining failed course instead of
    // placing it in a term (103, M3 req 108-109).
    exitExam: {
      request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExitExamRequest' },
      course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
      courseCode: { type: String, trim: true },
      courseName: { type: String, trim: true },
    },

    submittedAt: { type: Date }, // M3, req 107 (the latest submission)

    // Latest Coordinator decision (M4, reqs 110-113). After a rejection the note stays on the plan
    // so the advisor can read it while correcting the draft; a new submission does not clear it.
    decisionNote: { type: String, trim: true, maxlength: 1000 },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },

    // Every submission and decision, oldest first, so a rejected-and-resubmitted plan keeps its history.
    history: [historyEntrySchema],
  },
  { timestamps: true }
);

// Basic shape checks. The academic rules are in services/graduationPlanValidator.js.
graduationPlanSchema.pre('validate', function (next) {
  const seenTerms = new Set();
  const seenCourses = new Set();

  for (const t of this.terms || []) {
    const termKey = `${t.season} ${t.academicYear}`;
    if (seenTerms.has(termKey)) {
      this.invalidate('terms', `${termKey} appears more than once in the plan`);
      break;
    }
    seenTerms.add(termKey);

    for (const c of t.courses || []) {
      const id = String(c.course);
      if (seenCourses.has(id)) {
        this.invalidate('terms', `${c.code || 'A course'} is placed in more than one term`);
        return next();
      }
      seenCourses.add(id);
    }
  }

  const exitCourse = this.exitExam && this.exitExam.course;
  if (exitCourse) {
    if (!this.exitExam.request) {
      this.invalidate('exitExam.request', 'An exit exam must point to its approved exit-exam request');
    }
    if (seenCourses.has(String(exitCourse))) {
      this.invalidate('exitExam.course', 'A course covered by an exit exam cannot also be placed in a term');
    }
  }
  next();
});

// Helpers for the controllers (104-106, 110, 114).
graduationPlanSchema.methods.isEditable = function () {
  return EDITABLE_STATUSES.includes(this.status);
};
graduationPlanSchema.methods.isPrivate = function () {
  return PRIVATE_STATUSES.includes(this.status);
};
graduationPlanSchema.methods.isCreatedBy = function (userId) {
  return String(this.advisor) === String(userId);
};

graduationPlanSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

graduationPlanSchema.index({ student: 1, status: 1 }); // a student's plans (114)
graduationPlanSchema.index({ advisor: 1, updatedAt: -1 }); // the advisor's own plans and drafts (104-106)
graduationPlanSchema.index({ status: 1, submittedAt: -1 }); // the coordinator's list and filters (110, 111)

// An advisor has at most one private plan (draft or returned) per student, even on a double click.
graduationPlanSchema.index(
  { student: 1, advisor: 1 },
  { unique: true, partialFilterExpression: { status: 'draft' }, name: 'one_draft_per_advisor_student' }
);
graduationPlanSchema.index(
  { student: 1, advisor: 1 },
  { unique: true, partialFilterExpression: { status: 'rejected' }, name: 'one_returned_per_advisor_student' }
);

const GraduationPlan = mongoose.model('GraduationPlan', graduationPlanSchema);
GraduationPlan.STATUSES = STATUSES;
GraduationPlan.SEASONS = SEASONS;
GraduationPlan.EDITABLE_STATUSES = EDITABLE_STATUSES;
GraduationPlan.PRIVATE_STATUSES = PRIVATE_STATUSES;

module.exports = GraduationPlan;

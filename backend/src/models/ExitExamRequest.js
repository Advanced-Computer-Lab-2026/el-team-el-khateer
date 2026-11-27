const mongoose = require('mongoose');

// Owner: M3 | Sprint 2 - requirement 108: an advisor requests an exit exam for one of their advising
// students who has exactly one remaining failed course that cannot be repeated before graduation.
// The coordinator approves or rejects it with a note (M3, req 109). An approved exit exam lets the
// graduation plan represent that course by the exit exam (M10 req 103, M3 req 107).
// The student sees the status and the coordinator's response (M3, req 115).

// 'pending' -> 'approved' | 'rejected' (req 109).
const STATUSES = ['pending', 'approved', 'rejected'];

const exitExamRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who requested it

    // The failed course (req 108: "the request identifies the course").
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    // Copied when the request is made, so the request still reads correctly if the catalogue changes.
    courseCode: { type: String, required: true, trim: true },
    courseName: { type: String, required: true, trim: true },
    failedGrade: { type: String, trim: true }, // the final failing grade of the last attempt

    // Why the course cannot be placed in the next Winter, Spring or Summer term (req 108).
    reason: {
      type: String,
      required: [true, 'Please explain why the course cannot be repeated before graduation'],
      trim: true,
      maxlength: [1000, 'The reason can be at most 1000 characters'],
    },

    status: { type: String, enum: STATUSES, default: 'pending', required: true },

    // Coordinator decision (req 109).
    decisionNote: { type: String, trim: true, maxlength: 1000 },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

// Only one pending request per student and course, even if the advisor double-clicks Submit.
// (The controller also blocks a new request while one is approved. After a rejection a new one is allowed.)
exitExamRequestSchema.index(
  { student: 1, course: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
exitExamRequestSchema.index({ student: 1, createdAt: -1 }); // a student's requests, newest first (108, 115)
exitExamRequestSchema.index({ status: 1, createdAt: -1 }); // the coordinator's list (109)

const ExitExamRequest = mongoose.model('ExitExamRequest', exitExamRequestSchema);
ExitExamRequest.STATUSES = STATUSES;

module.exports = ExitExamRequest;
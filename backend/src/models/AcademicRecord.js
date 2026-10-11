const mongoose = require('mongoose');

// Owner: M10 - requirements 54-56, 61.
const academicRecordSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
    },

    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Term',
      required: true,
    },

    // Grade of the regular term exam ('IP' while the course is in progress).
    grade: {
      type: String,
      required: true,
      trim: true,
    },

    // Makeup results, only set when the student sat that makeup (req 55).
    // The final grade is the latest result: second makeup, else first makeup, else grade.
    firstMakeupGrade: { type: String, trim: true },
    secondMakeupGrade: { type: String, trim: true },

    status: {
      type: String,
      enum: ['completed', 'current'],
      required: true,
    },
  },
  { timestamps: true }
);

academicRecordSchema.index(
  { student: 1, course: 1, term: 1 },
  { unique: true }
);

module.exports = mongoose.model('AcademicRecord', academicRecordSchema);

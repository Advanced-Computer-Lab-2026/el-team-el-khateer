const mongoose = require('mongoose');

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

    grade: {
      type: String,
      required: true,
      trim: true,
    },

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
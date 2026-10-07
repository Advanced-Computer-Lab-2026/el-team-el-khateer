const mongoose = require('mongoose');

// Owner: M6 - requirements 18-21. Electives live in the same catalogue (type: 'elective').
const COURSE_TYPES = ['core', 'elective', 'huma'];
const MAJORS = ['CS', 'DMET'];
const SEASONS = ['Winter', 'Spring', 'Summer'];

const courseSchema = new mongoose.Schema(
  {
    // Stored uppercase with one space, e.g. "CSEN 301".
    code: {
      type: String,
      required: [true, 'Course code is required'],
      unique: true,
      set: (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').toUpperCase() : v),
      match: [/^[A-Z]{2,6} \d{3,4}$/, 'Course code must look like CSEN 301'],
    },
    name: { type: String, required: [true, 'Course name is required'], trim: true },

    creditHours: { type: Number, required: [true, 'Credit hours are required'], min: [1, 'Credit hours must be at least 1'] },
    // Weekly contact hours from the curriculum sheet (2 hours = 1 lecture / tutorial / lab).
    lectureHours: { type: Number, default: 0, min: [0, 'Lecture hours cannot be negative'] },
    tutorialHours: { type: Number, default: 0, min: [0, 'Tutorial hours cannot be negative'] },
    labHours: { type: Number, default: 0, min: [0, 'Lab hours cannot be negative'] },

    type: { type: String, enum: COURSE_TYPES, required: [true, 'Course type is required'] },
    faculty: { type: String, default: 'MET', trim: true },

    // Which majors take the course and in which semester. A list because the semester can
    // differ per major (DMET 502 is semester 5 for DMET and semester 7 for CS).
    majors: {
      type: [
        {
          _id: false,
          major: { type: String, enum: MAJORS, required: true },
          recommendedSemester: {
            type: Number,
            required: [true, 'Recommended semester is required'],
            min: [1, 'Recommended semester must be between 1 and 10'],
            max: [10, 'Recommended semester must be between 1 and 10'],
          },
        },
      ],
      validate: [
        { validator: (v) => v.length > 0, message: 'Select at least one major' },
        { validator: (v) => new Set(v.map((m) => m.major)).size === v.length, message: 'Each major can only be listed once' },
      ],
    },

    offeringSeasons: {
      type: [{ type: String, enum: SEASONS }],
      validate: { validator: (v) => v.length > 0, message: 'Select at least one offering season' },
    },

    prerequisites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
  },
  { timestamps: true }
);

courseSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('Course', courseSchema);

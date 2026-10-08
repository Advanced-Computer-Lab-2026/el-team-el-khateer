// Owner: M10 - Academic History seed
// Safe to re-run: does not wipe users or courses.

require('dotenv').config();
const mongoose = require('mongoose');

const User = require('../models/User');
const Course = require('../models/Course');
const Term = require('../models/Term');
const AcademicRecord = require('../models/AcademicRecord');

async function seedAcademicHistory() {
  await mongoose.connect(process.env.MONGO_URI);

  // Make sure the terms needed by the academic-history data exist.
  const winter = await Term.findOneAndUpdate(
    { academicYear: '2025-2026', season: 'Winter' },
    {
      academicYear: '2025-2026',
      season: 'Winter',
      termStart: new Date('2026-01-01'),
      termEnd: new Date('2026-02-15'),
      teachingStart: new Date('2026-01-05'),
      teachingEnd: new Date('2026-02-10'),
      advisingDeadline: new Date('2026-01-10'),
      swapDeadline: new Date('2026-01-12'),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const spring = await Term.findOneAndUpdate(
    { academicYear: '2025-2026', season: 'Spring' },
    {
      academicYear: '2025-2026',
      season: 'Spring',
      termStart: new Date('2026-02-20'),
      termEnd: new Date('2026-06-30'),
      teachingStart: new Date('2026-02-23'),
      teachingEnd: new Date('2026-06-20'),
      advisingDeadline: new Date('2026-02-25'),
      swapDeadline: new Date('2026-03-01'),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  // Find seeded advising students.
  const students = await User.find({
    role: 'student',
    studentType: 'advising',
  }).limit(3);

  if (students.length === 0) {
    throw new Error('No advising students found. Run npm run seed first.');
  }

  // Use courses that already exist in the course seed.
  const courses = await Course.find({
    type: 'core',
  })
    .sort({ code: 1 })
    .limit(3);

  if (courses.length < 3) {
    throw new Error('Not enough core courses found. Run npm run seed:courses first.');
  }

  let created = 0;

  for (const student of students) {
    const completedCourse = courses[0];

    await AcademicRecord.findOneAndUpdate(
      {
        student: student._id,
        course: completedCourse._id,
        term: winter._id,
      },
      {
        student: student._id,
        course: completedCourse._id,
        term: winter._id,
        grade: 'A',
        status: 'completed',
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    created += 1;

    const currentCourse = courses[1];

    await AcademicRecord.findOneAndUpdate(
      {
        student: student._id,
        course: currentCourse._id,
        term: spring._id,
      },
      {
        student: student._id,
        course: currentCourse._id,
        term: spring._id,
        grade: 'IP',
        status: 'current',
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    created += 1;
  }

  console.log(`Seeded/updated ${created} academic records.`);
  console.log(`Students covered: ${students.map((s) => s.studentId).join(', ')}`);

  await mongoose.disconnect();
}

seedAcademicHistory().catch((err) => {
  console.error(err);
  process.exit(1);
});
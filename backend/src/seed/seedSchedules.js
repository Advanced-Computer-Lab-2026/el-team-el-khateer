// Run with: npm run seed:schedules (from /backend)
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');
const StudentSchedule = require('../models/StudentSchedule');

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const PERIODS = [
  { start: '08:30', end: '10:00' },
  { start: '10:00', end: '11:30' },
  { start: '11:30', end: '13:00' },
  { start: '13:00', end: '14:30' },
  { start: '14:30', end: '16:00' },
];

/**
 * Helper to generate non-overlapping slots for a course based on its hours.
 * 2 hours = 1 slot.
 */
function generateSlots(course, scheduleEntries, studentOffset, courseIdx) {
  const slots = [];
  const needed = {
    lecture: Math.floor(course.lectureHours / 2),
    tutorial: Math.floor(course.tutorialHours / 2),
    lab: Math.floor(course.labHours / 2),
  };

  for (const [type, count] of Object.entries(needed)) {
    for (let i = 0; i < count; i++) {
      let found = false;
      let attempts = 0;
      // Use all possible combinations of day and period
      while (!found && attempts < DAYS.length * PERIODS.length) {
        const dayIdx = (studentOffset + courseIdx + attempts) % DAYS.length;
const periodIdx = (studentOffset + courseIdx + Math.floor(attempts / DAYS.length)) % PERIODS.length;

        const day = DAYS[dayIdx];
        const period = PERIODS[periodIdx];

        // Check overlap with existing slots in this schedule AND slots already placed for this course
        const overlaps = scheduleEntries.some(entry =>
          entry.slots.some(s => s.day === day && s.startTime === period.start)
        ) || slots.some(s => s.day === day && s.startTime === period.start);

        if (!overlaps) {
          slots.push({
            type,
            day,
            startTime: period.start,
            endTime: period.end,
            location: 'Room ' + (101 + ((studentOffset + attempts + courseIdx) % 10)),
          });
          found = true;
        }
        attempts++;
      }
      if (!found) throw new Error(`Could not place slot for course ${course.code} in student schedule`);
    }
  }
  return slots;
}

async function seedAdvisingSchedules() {
  console.log('Seeding advising schedules...');

  const term = 'Winter 2026';
  const advisingStudentsData = [
    { id: '64-10001', status: 'processed' }, // Omar Hassan
    { id: '64-10005', status: 'processed' }, // Mariam Samir
    { id: '64-10007', status: 'processed' }, // Hana Ibrahim
    { id: '64-10009', status: 'processed' }, // Laila Magdy
    { id: '64-10002', status: 'ready_for_review' }, // Sara Mostafa
    { id: '64-10004', status: 'ready_for_review' }, // Nour Khaled
    { id: '64-10008', status: 'ready_for_review' }, // Karim Fathy
    { id: '64-10003', status: 'draft' }, // Youssef Adel
    { id: '64-10006', status: 'draft' }, // Ahmed Tarek
    { id: '64-10010', status: 'draft' }, // Ziad Nabil
  ];

  for (const data of advisingStudentsData) {
    const user = await User.findOne({ studentId: data.id });
    if (!user) throw new Error(`User not found for studentId: ${data.id}`);

    // Pick courses
    let courseCodes = [];
    const isDraft = data.status === 'draft';
    const numCourses = isDraft ? 3 : 5;

    // 1. Courses from current semester using $elemMatch
    const currentSemCourses = await Course.find({
      majors: {
        $elemMatch: { recommendedSemester: user.currentSemester, major: user.major }
      }
    });
    courseCodes = currentSemCourses.map(c => c.code).slice(0, numCourses - 1);

    // 2. Add a retake or elective if not enough
    if (courseCodes.length < numCourses - 1) {
      const otherCourses = await Course.find({
        majors: { $elemMatch: { major: user.major } }
      }).limit(numCourses - 1 - courseCodes.length);
      courseCodes.push(...otherCourses.map(c => c.code));
    }

    // 3. Add one retake from a previous semester
    const prevCourses = await Course.find({
      majors: {
        $elemMatch: { recommendedSemester: { $lt: user.currentSemester }, major: user.major }
      }
    });
    if (prevCourses.length > 0) {
      courseCodes.push(prevCourses[0].code);
    }

    // Rule 6: Dedupe course codes
    courseCodes = [...new Set(courseCodes)];

    const entries = [];
    const studentOffset = parseInt(data.id.split('-')[1]) % PERIODS.length;

    for (let i = 0; i < courseCodes.length; i++) {
      const code = courseCodes[i];
      const course = await Course.findOne({ code });
      if (!course) throw new Error(`Course not found for code: ${code}`);

      let slots = generateSlots(course, entries, studentOffset, i);

      entries.push({ course: course._id, slots });
    }

    // Rule 3: For drafts, deterministically remove the lab slot from the first course that has a lab
    if (isDraft) {
      let foundLab = false;
      for (let i = 0; i < entries.length; i++) {
        const labIdx = entries[i].slots.findIndex(s => s.type === 'lab');
        if (labIdx !== -1) {
          entries[i].slots.splice(labIdx, 1);
          foundLab = true;
          break;
        }
      }
      // If no lab was found, just remove the last slot of the first course to ensure it's incomplete
      if (!foundLab && entries.length > 0) {
        entries[0].slots.pop();
      }
    }

    // Rule 7: Use .create for validation
    await StudentSchedule.create({
      student: user._id,
      studentType: 'advising',
      term,
      status: data.status,
      entries,
    });

    // Summary for this student
    const totalSlots = entries.reduce((sum, e) => sum + e.slots.length, 0);
    console.log(`Student: ${user.fullName} | Status: ${data.status} | Courses: ${entries.length} | Slots: ${totalSlots}`);
  }
  console.log('Advising schedules seeded successfully.');
}

async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    // Delete only advising schedules
    await StudentSchedule.deleteMany({ studentType: 'advising' });

    await seedAdvisingSchedules();

    console.log('Schedules seeding complete.');
  } catch (err) {
    console.error(err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
  }
}

seed();

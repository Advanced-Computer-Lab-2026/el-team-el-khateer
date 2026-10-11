// Owner: M10 - Academic History seed (reqs 54, 55, 56, 61)
// Run with: node src/seed/seedAcademicHistory.js   (from /backend), after users, courses and terms.
// Gives each of the 10 advising students (looked up by studentId) a full academic history:
// every semester before their current one is completed with grades, the current semester is
// in progress, and each student gets the cases the requirements need:
//   - failed courses (probation students), unattended courses (mandatory candidates, req 61)
//   - first-makeup, second-makeup and Summer results (transcript, req 55)
// Safe to re-run: only academic records are rebuilt. Existing terms are never changed;
// older finished terms are only created when they are missing.

require('dotenv').config();
const mongoose = require('mongoose');

const User = require('../models/User');
const Course = require('../models/Course');
const Term = require('../models/Term');
const AcademicRecord = require('../models/AcademicRecord');
const { getCurrentTerm } = require('../services/termService');

const ADVISING_STUDENT_IDS = [
  '64-10001', '64-10002', '64-10003', '64-10004', '64-10005',
  '64-10006', '64-10007', '64-10008', '64-10009', '64-10010',
];

// GUC scale, best to worst. F (5.0) is the only failing grade.
const GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D'];
const GRADE_POINTS = [0.7, 1.0, 1.3, 1.7, 2.0, 2.3, 2.7, 3.0, 3.3, 3.7, 4.0];

const startOf = (day) => new Date(`${day}T00:00:00`);
const endOf = (day) => new Date(`${day}T23:59:59`);

// A term "slot" counts Winter and Spring terms in order: Winter 2025-2026 = 2 * 2025,
// Spring 2025-2026 = 2 * 2025 + 1. Summer is handled separately.
const slotOf = (startYear, season) => 2 * startYear + (season === 'Spring' ? 1 : 0);

// Finds the Winter/Spring term of a slot, creating it as a finished term when it is missing.
async function getTermForSlot(slot) {
  const startYear = Math.floor(slot / 2);
  const season = slot % 2 === 0 ? 'Winter' : 'Spring';
  const academicYear = `${startYear}-${startYear + 1}`;

  const existing = await Term.findOne({ academicYear, season });
  if (existing) return existing;

  const y = startYear;
  const dates =
    season === 'Winter'
      ? [`${y}-09-13`, `${y + 1}-01-29`, `${y}-09-20`, `${y + 1}-01-08`, `${y}-10-04`, `${y}-09-27`]
      : [`${y + 1}-02-07`, `${y + 1}-06-18`, `${y + 1}-02-14`, `${y + 1}-05-28`, `${y + 1}-02-28`, `${y + 1}-02-21`];

  return Term.create({
    academicYear,
    season,
    termStart: startOf(dates[0]),
    termEnd: endOf(dates[1]),
    teachingStart: startOf(dates[2]),
    teachingEnd: endOf(dates[3]),
    advisingDeadline: endOf(dates[4]),
    swapDeadline: endOf(dates[5]),
  });
}

// Grade near the student's GPA, varied a little per course so transcripts look real.
function gradeFor(gpa, studentIndex, courseIndex) {
  let base = 0;
  GRADE_POINTS.forEach((points, index) => {
    if (Math.abs(points - gpa) < Math.abs(GRADE_POINTS[base] - gpa)) base = index;
  });
  const offset = ((studentIndex * 7 + courseIndex * 3) % 5) - 2;
  return GRADES[Math.min(GRADES.length - 1, Math.max(0, base + offset))];
}

async function seedAcademicHistory() {
  await mongoose.connect(process.env.MONGO_URI);

  const currentTerm = await getCurrentTerm();
  if (!currentTerm) throw new Error('No current term found. Run npm run seed:all first.');
  if (currentTerm.season === 'Summer') throw new Error('This seed expects a Winter or Spring current term.');

  const currentSlot = slotOf(Number(currentTerm.academicYear.slice(0, 4)), currentTerm.season);

  const allCourses = await Course.find().sort({ code: 1 }).lean();
  if (allCourses.length === 0) throw new Error('No courses found. Run npm run seed:courses first.');

  // Courses a student of this major takes in a semester: all core and humanities, plus two electives.
  function coursesOfSemester(major, semester) {
    const inSemester = allCourses.filter((course) =>
      course.majors.some((m) => m.major === major && m.recommendedSemester === semester)
    );
    return [
      ...inSemester.filter((course) => course.type !== 'elective'),
      ...inSemester.filter((course) => course.type === 'elective').slice(0, 2),
    ];
  }

  const students = await User.find({ role: 'student', studentId: { $in: ADVISING_STUDENT_IDS } }).sort({ studentId: 1 });
  if (students.length === 0) throw new Error('No advising students found. Run npm run seed first.');

  await AcademicRecord.deleteMany({ student: { $in: students.map((student) => student._id) } });

  const records = [];

  for (const [studentIndex, student] of students.entries()) {
    const semesterNow = student.currentSemester || 1;
    const onProbation = (student.gpa ?? 0) >= 3.7;
    let courseIndex = 0;

    // The last finished semester sits in the latest finished term of its season
    // (odd semesters are Winter, even semesters are Spring); earlier ones go back term by term.
    const lastDone = semesterNow - 1;
    const lastDoneParity = lastDone % 2 === 1 ? 0 : 1;
    let lastDoneSlot = currentSlot - 1;
    if (lastDoneSlot % 2 !== lastDoneParity) lastDoneSlot -= 1;

    for (let semester = 1; semester <= lastDone; semester += 1) {
      const term = await getTermForSlot(lastDoneSlot - (lastDone - semester));
      const courses = coursesOfSemester(student.major, semester);

      for (const [position, course] of courses.entries()) {
        courseIndex += 1;
        const record = {
          student: student._id,
          course: course._id,
          term: term._id,
          grade: gradeFor(student.gpa ?? 2.5, studentIndex, courseIndex),
          status: 'completed',
        };

        if (semester === lastDone) {
          // Unattended: the student never took this course (mandatory candidate, req 61).
          if (studentIndex % 3 === 0 && courses.length > 2 && position === courses.length - 1) continue;

          // Probation students failed two courses, including the first makeup.
          if (onProbation && position < 2) {
            record.grade = 'F';
            record.firstMakeupGrade = 'F';
          }
        }

        // Failed the term exam, passed in the first makeup.
        if (semester === lastDone - 1 && position === 0) {
          record.grade = 'F';
          record.firstMakeupGrade = 'D';
        }

        // Failed the term exam and the first makeup, passed in the second makeup.
        if (semester === lastDone - 2 && position === 0 && studentIndex % 2 === 1) {
          record.grade = 'F';
          record.firstMakeupGrade = 'F';
          record.secondMakeupGrade = 'C';
        }

        // Failed in Winter 2025-2026 and passed the retake in Summer 2025-2026.
        const summerPosition = semester === lastDone ? 2 : 1;
        if (
          studentIndex % 2 === 0 &&
          term.academicYear === '2025-2026' &&
          term.season === 'Winter' &&
          position === summerPosition
        ) {
          const summer = await Term.findOne({ academicYear: '2025-2026', season: 'Summer' });
          if (summer) {
            record.grade = 'F';
            record.firstMakeupGrade = 'F';
            records.push({
              student: student._id,
              course: course._id,
              term: summer._id,
              grade: 'C+',
              status: 'completed',
            });
          }
        }

        records.push(record);
      }
    }

    // Current semester: in progress in the current term.
    for (const course of coursesOfSemester(student.major, semesterNow)) {
      records.push({
        student: student._id,
        course: course._id,
        term: currentTerm._id,
        grade: 'IP',
        status: 'current',
      });
    }
  }

  await AcademicRecord.insertMany(records);

  console.log(`Seeded ${records.length} academic records.`);
  console.log(`Students covered: ${students.map((student) => student.studentId).join(', ')}`);

  await mongoose.disconnect();
}

seedAcademicHistory().catch((err) => {
  console.error(err);
  process.exit(1);
});

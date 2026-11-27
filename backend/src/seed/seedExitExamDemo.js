// Run with: npm run seed:exit-exam-demo   (from /backend), AFTER npm run seed:all.
// Owner: M3 (Jolie) - demo data for the exit-exam requirements (108, 109, 115) and the graduation plan
// with an exit exam (107, 113, 114).
//
// The normal seed has no student who is eligible for an exit exam, so this script ADDS one demo student:
//   - "Rana Mahmoud" (64-10011), DMET, semester 9, advisor Meriam Khalifa, password Password123!
//   - a copy of Laila Magdy's (64-10009) academic records, except that MATH 203 is failed (F, first makeup F).
//     MATH 203 is offered only in Spring, and the next Spring term is already full with the student's
//     semester-10 courses (18 of 24 hours), so MATH 203 cannot be repeated before graduation.
//   - one REJECTED and one PENDING exit-exam request, so the coordinator can approve the pending one live.
//
// Add-only: it does not change or delete any existing user, record or seed file.
// Safe to re-run: if the demo student already exists, it stops without changing anything.
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const Course = require('../models/Course');
const AcademicRecord = require('../models/AcademicRecord');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const ExitExamRequest = require('../models/ExitExamRequest');
const { loadStudentCourses } = require('../services/graduationPlanValidator');

const PASSWORD = 'Password123!'; // same as every seeded account (dev only)
const DEMO_STUDENT_ID = '64-10011';
const DEMO_EMAIL = 'rana.mahmoud@student.guc.edu.eg';
const SOURCE_STUDENT_ID = '64-10009'; // Laila Magdy: her course situation makes MATH 203 eligible
const ADVISOR_EMAIL = 'meriam.khalifa@guc.edu.eg';
const FAILED_COURSE_CODE = 'MATH 203';

const REASON =
  'MATH 203 is only offered in Spring, and the next Spring term is already full with the remaining ' +
  'semester-10 courses (18 of the 24-hour limit). Adding MATH 203 (8 hours) would exceed the limit, ' +
  'so it cannot be repeated before graduation.';

async function seedExitExamDemo() {
  await mongoose.connect(process.env.MONGO_URI);

  // 1. Stop if the demo student is already there (safe to re-run).
  const existing = await User.findOne({ $or: [{ studentId: DEMO_STUDENT_ID }, { email: DEMO_EMAIL }] });
  if (existing) {
    console.log(`Skipped: the demo student ${DEMO_STUDENT_ID} already exists. Nothing was changed.`);
    return;
  }

  // 2. Find what the demo needs. Each one comes from npm run seed:all.
  const source = await User.findOne({ studentId: SOURCE_STUDENT_ID });
  const advisor = await User.findOne({ email: ADVISOR_EMAIL, role: 'advisor' });
  const coordinator = await User.findOne({ role: 'coordinator' });
  const course = await Course.findOne({ code: FAILED_COURSE_CODE });
  if (!source || !advisor || !coordinator || !course) {
    throw new Error(
      `Missing seed data (student ${SOURCE_STUDENT_ID}, advisor ${ADVISOR_EMAIL}, a coordinator or course ` +
        `${FAILED_COURSE_CODE}). Run npm run seed:all first.`
    );
  }

  // 3. Create the demo advising student, assigned to Meriam.
  const student = await User.create({
    fullName: 'Rana Mahmoud',
    email: DEMO_EMAIL,
    passwordHash: await bcrypt.hash(PASSWORD, 10),
    role: 'student',
    studentType: 'advising',
    studentId: DEMO_STUDENT_ID,
    major: source.major,
    currentSemester: source.currentSemester,
    studyGroup: source.studyGroup,
    gpa: source.gpa,
    academicStanding: source.academicStanding,
    isActive: true,
    advisor: advisor._id,
  });

  // The advisor history (req 14) gets the same record the Coordinator's "assign advisor" creates.
  await AdvisorAssignment.create({ student: student._id, advisor: advisor._id, assignedBy: coordinator._id });

  // 4. Copy Laila's academic records to the demo student; every MATH 203 attempt becomes F / F.
  const sourceRecords = await AcademicRecord.find({ student: source._id }).lean();
  const copies = sourceRecords.map(({ _id, createdAt, updatedAt, __v, ...record }) => {
    const copy = { ...record, student: student._id };
    if (String(record.course) === String(course._id)) {
      copy.grade = 'F';
      copy.firstMakeupGrade = 'F';
      delete copy.secondMakeupGrade;
    }
    return copy;
  });
  await AcademicRecord.insertMany(copies);

  // 5. Check the result with the app's own rules: exactly one remaining failed course, and it is MATH 203.
  const { failed } = await loadStudentCourses(student);
  const failedCodes = failed.map((c) => c.code);
  if (failedCodes.length !== 1 || failedCodes[0] !== FAILED_COURSE_CODE) {
    console.warn(
      `Warning: the demo student's remaining failed courses are [${failedCodes.join(', ')}], ` +
        `not only ${FAILED_COURSE_CODE}. The exit-exam demo may not work as expected.`
    );
  }

  // 6. Exit-exam requests: one rejected (older) and one pending (for the live approval).
  const now = Date.now();
  const base = {
    student: student._id,
    advisor: advisor._id,
    course: course._id,
    courseCode: course.code,
    courseName: course.name,
    failedGrade: 'F',
    reason: REASON,
  };
  await ExitExamRequest.create({
    ...base,
    status: 'rejected',
    decisionNote:
      "Rejected for now: please check first whether a summer course could free up space in the student's Spring term.",
    decidedBy: coordinator._id,
    decidedAt: new Date(now - 60 * 60 * 1000), // one hour ago
    createdAt: new Date(now - 2 * 60 * 60 * 1000), // two hours ago
  });
  await ExitExamRequest.create({ ...base, status: 'pending', createdAt: new Date(now - 30 * 60 * 1000) });

  console.log(`Created demo student ${student.fullName} (${DEMO_STUDENT_ID}), ${DEMO_EMAIL} / ${PASSWORD}`);
  console.log(`  Advisor: ${advisor.fullName}. Copied ${copies.length} academic records; ${FAILED_COURSE_CODE} = F.`);
  console.log(`  Remaining failed courses: ${failedCodes.join(', ') || 'none'}`);
  console.log('  Exit-exam requests: 1 rejected + 1 pending (approve it live as the coordinator).');
}

seedExitExamDemo()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
// Bachelor-project eligibility (reqs 59, 60). Owner: M4.
// Eligible when every non-elective course of semesters 1-6 is passed and every English course
// (including RPW) is passed. One or two FAILED semester 1-6 courses are tolerated, but only
// when all English courses are complete. Pass/fail uses M10's rules (makeups count).
const { getPassedRecords } = require('./remainingCourses');

// English courses in the curriculum seed (seedCourses.js "English courses" block).
const ENGLISH_COURSE_CODES = ['AS 102', 'SM 101', 'RPW 401', 'CPS 402'];
const LAST_REQUIRED_SEMESTER = 6;
const MAX_FAILED_COURSES = 2;

// courses: the student's major courses [{ _id, code, type, majors }]
// records: the student's AcademicRecords with `course` populated
function evaluateBachelorEligibility(student, courses, records) {
  const ids = (list) => new Set(list.filter((r) => r.course).map((r) => String(r.course._id)));
  const passed = ids(getPassedRecords(records));
  const current = ids(records.filter((r) => r.status === 'current'));
  const attempted = ids(records.filter((r) => r.status === 'completed'));

  const semesterOf = (course) => {
    const entry = (course.majors || []).find((m) => m.major === student.major);
    return entry ? entry.recommendedSemester : null;
  };

  const required = courses.filter((c) => {
    const semester = semesterOf(c);
    return c.type !== 'elective' && semester !== null && semester <= LAST_REQUIRED_SEMESTER;
  });
  const english = courses.filter((c) => ENGLISH_COURSE_CODES.includes(c.code));

  const notPassed = (c) => !passed.has(String(c._id));
  const unfinished = required.filter(notPassed);
  const failed = unfinished.filter((c) => attempted.has(String(c._id)) && !current.has(String(c._id)));
  const notCompleted = unfinished.filter((c) => !failed.includes(c));
  const missingEnglish = english.filter(notPassed);

  const codes = (list) => list.map((c) => c.code);
  const reasons = [];
  if (notCompleted.length) reasons.push(`Not completed (semesters 1-6): ${codes(notCompleted).join(', ')}`);
  if (failed.length > MAX_FAILED_COURSES) {
    reasons.push(`More than ${MAX_FAILED_COURSES} failed courses (semesters 1-6): ${codes(failed).join(', ')}`);
  }
  if (missingEnglish.length) reasons.push(`English courses not completed: ${codes(missingEnglish).join(', ')}`);

  return {
    eligible: reasons.length === 0,
    failedCourses: codes(failed),
    notCompletedCourses: codes(notCompleted),
    missingEnglish: codes(missingEnglish),
    reasons,
  };
}

module.exports = { ENGLISH_COURSE_CODES, evaluateBachelorEligibility };
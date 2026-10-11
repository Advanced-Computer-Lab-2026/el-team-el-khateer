// Owner: M10 - Requirement 54 - Remaining courses
const Course = require('../models/Course');

// GUC scale: 0.7 (A+) ... 4.0 (D) pass, 5.0 (F) fail. Letter grades starting with F also fail.
function isFailingGrade(grade) {
  if (!grade) return false;
  const value = String(grade).trim().toUpperCase();
  if (value.startsWith('F')) return true;
  const numeric = Number(value);
  return !Number.isNaN(numeric) && numeric > 4.0;
}

// The grade that counts: second makeup, else first makeup, else the term grade.
function getFinalGrade(record) {
  return record.secondMakeupGrade || record.firstMakeupGrade || record.grade;
}

// A completed record only counts as passed when its final grade is not failing.
function getPassedRecords(records) {
  return records.filter(
    (record) => record.status === 'completed' && !isFailingGrade(getFinalGrade(record))
  );
}

// Remaining courses = courses of the student's major that are neither passed nor current.
// Each course carries its credit hours, prerequisites, offering seasons and recommended semester.
async function getRemainingCourses(student, records) {
  const passedIds = new Set(
    getPassedRecords(records)
      .filter((record) => record.course)
      .map((record) => record.course._id.toString())
  );

  const currentIds = new Set(
    records
      .filter((record) => record.status === 'current' && record.course)
      .map((record) => record.course._id.toString())
  );

  const majorCourses = await Course.find({ 'majors.major': student.major })
    .select('code name creditHours prerequisites offeringSeasons type faculty majors')
    .populate('prerequisites', 'code name')
    .lean();

  return majorCourses
    .filter((course) => {
      const id = course._id.toString();
      return !passedIds.has(id) && !currentIds.has(id);
    })
    .map((course) => {
      const majorEntry = course.majors.find((m) => m.major === student.major);
      return {
        _id: course._id,
        code: course.code,
        name: course.name,
        creditHours: course.creditHours,
        type: course.type,
        prerequisites: course.prerequisites || [],
        offeringSeasons: course.offeringSeasons || [],
        recommendedSemester: majorEntry?.recommendedSemester ?? null,
      };
    })
    .sort(
      (a, b) =>
        (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99) ||
        a.code.localeCompare(b.code)
    );
}

module.exports = {
  isFailingGrade,
  getFinalGrade,
  getPassedRecords,
  getRemainingCourses,
};

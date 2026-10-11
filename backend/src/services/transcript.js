// Owner: M10 - Requirements 55, 56 - Transcript of one attended academic year
const AcademicRecord = require('../models/AcademicRecord');
const { HttpError } = require('../middleware/errorHandler');
const { getFinalGrade, isFailingGrade } = require('./remainingCourses');

const SEASONS = ['Winter', 'Spring', 'Summer'];

// Builds the transcript shown on screen and printed in the PDF, so both always match.
// academicYear is optional: when missing, the latest attended year is used.
async function buildTranscript(student, academicYear) {
  const records = await AcademicRecord.find({ student: student._id })
    .populate('course', 'code name creditHours')
    .populate('term', 'academicYear season')
    .lean();

  const attendedYears = [
    ...new Set(records.map((record) => record.term?.academicYear).filter(Boolean)),
  ].sort();

  const year = academicYear || attendedYears[attendedYears.length - 1] || null;

  if (academicYear && !attendedYears.includes(academicYear)) {
    throw new HttpError(404, `The student did not attend the academic year ${academicYear}`);
  }

  const yearRecords = records.filter((record) => record.term?.academicYear === year);

  const terms = SEASONS.map((season) => {
    const courses = yearRecords
      .filter((record) => record.term.season === season && record.course)
      .map((record) => {
        const finalGrade = getFinalGrade(record);
        const inProgress = record.status === 'current';
        return {
          code: record.course.code,
          name: record.course.name,
          creditHours: record.course.creditHours,
          grade: record.grade,
          firstMakeupGrade: record.firstMakeupGrade || null,
          secondMakeupGrade: record.secondMakeupGrade || null,
          finalGrade,
          status: record.status,
          result: inProgress ? 'In progress' : isFailingGrade(finalGrade) ? 'Failed' : 'Passed',
        };
      })
      .sort((a, b) => a.code.localeCompare(b.code));

    return {
      season,
      creditHours: courses.reduce((total, course) => total + (course.creditHours || 0), 0),
      courses,
    };
  }).filter((term) => term.courses.length > 0);

  return {
    student: {
      fullName: student.fullName,
      email: student.email,
      studentId: student.studentId,
      major: student.major,
    },
    attendedYears,
    academicYear: year,
    totalCreditHours: terms.reduce((total, term) => total + term.creditHours, 0),
    terms,
  };
}

module.exports = { buildTranscript };

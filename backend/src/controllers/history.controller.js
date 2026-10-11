// Owner: M10 - Requirements 54, 56, 61 - Academic history
const AcademicRecord = require('../models/AcademicRecord');
const { generateTranscriptPdf } = require('../services/transcriptPdf');
const { buildTranscript } = require('../services/transcript');
const {
  getFinalGrade,
  getPassedRecords,
  getRemainingCourses,
} = require('../services/remainingCourses');
const { getMandatoryCandidates } = require('../services/mandatoryCourses');

const seasonOrder = { Winter: 1, Spring: 2, Summer: 3 };

// Oldest term first, then course code.
function compareByTermThenCode(a, b) {
  const yearA = a.term?.academicYear || '';
  const yearB = b.term?.academicYear || '';
  if (yearA !== yearB) return yearA.localeCompare(yearB);
  const seasonDiff = (seasonOrder[a.term?.season] || 99) - (seasonOrder[b.term?.season] || 99);
  if (seasonDiff !== 0) return seasonDiff;
  return (a.course?.code || '').localeCompare(b.course?.code || '');
}

// Req 54: completed courses with grades, current courses and remaining courses.
async function getAcademicHistory(req, res, next) {
  try {
    // Student lookup and access rules are handled by middleware/historyAccess.js
    const student = req.student;

    const records = (
      await AcademicRecord.find({ student: student._id })
        .populate('course', 'code name creditHours type')
        .populate('term', 'academicYear season')
        .lean()
    )
      .filter((record) => record.course)
      .sort(compareByTermThenCode);

    const completedRecords = records.filter((record) => record.status === 'completed');
    const currentRecords = records.filter((record) => record.status === 'current');

    // Remaining = major courses not yet passed and not currently taken (failed ones stay remaining).
    const remainingCourses = await getRemainingCourses(student, records);

    const remainingHours = remainingCourses.reduce(
      (total, course) => total + (course.creditHours || 0),
      0
    );

    // Completed credit hours only count passed courses.
    const completedHours = getPassedRecords(records).reduce(
      (total, record) => total + (record.course.creditHours || 0),
      0
    );

    res.json({
      student: {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        studentId: student.studentId,
        major: student.major,
        gpa: student.gpa,
        currentSemester: student.currentSemester,
        studentType: student.studentType,
        advisor: student.advisor,
      },

      completedHours,
      remainingHours,

      completedCourses: completedRecords.map((record) => ({
        course: record.course,
        // Final grade: the latest result among the term exam and the makeups.
        grade: getFinalGrade(record),
        term: record.term,
      })),

      currentCourses: currentRecords.map((record) => ({
        course: record.course,
        term: record.term,
      })),

      remainingCourses,
    });
  } catch (err) {
    next(err);
  }
}

// Req 56: the PDF is built from the same data as the transcript shown on screen.
async function downloadTranscriptPdf(req, res, next) {
  try {
    const transcript = await buildTranscript(req.student, req.query.academicYear);
    generateTranscriptPdf(res, transcript);
  } catch (err) {
    next(err);
  }
}

// Req 61: failed and unattended courses as mandatory-course candidates.
async function getMandatoryCourseCandidates(req, res, next) {
  try {
    // Student lookup and access rules are handled by middleware/historyAccess.js
    const student = req.student;

    const records = await AcademicRecord.find({ student: student._id })
      .populate('course', 'code name')
      .populate('term', 'academicYear season')
      .lean();

    const candidates = await getMandatoryCandidates(student, records);

    res.json({
      student: {
        fullName: student.fullName,
        studentId: student.studentId,
        major: student.major,
        currentSemester: student.currentSemester,
      },
      ...candidates,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAcademicHistory,
  downloadTranscriptPdf,
  getMandatoryCourseCandidates,
};

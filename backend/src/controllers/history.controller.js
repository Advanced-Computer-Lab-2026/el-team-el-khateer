
const AcademicRecord = require('../models/AcademicRecord');
const { generateTranscriptPdf } = require('../services/transcriptPdf');
const {
  getPassedRecords,
  getRemainingCourses,
} = require('../services/remainingCourses');
const { getMandatoryCandidates } = require('../services/mandatoryCourses');

async function getAcademicHistory(req, res, next) {
  try {
    // Student lookup and access rules are handled by middleware/historyAccess.js
    const student = req.student;

    // Get all academic records for this student.
    const records = await AcademicRecord.find({
      student: student._id,
    })
      .populate(
        'course',
        'code name creditHours prerequisites offeringSeasons type faculty'
      )
      .populate('term', 'academicYear season')
      .sort({ 'term.academicYear': 1, 'term.season': 1 });

    const completedRecords = records.filter(
      (record) => record.status === 'completed'
    );

    const currentRecords = records.filter(
      (record) => record.status === 'current'
    );

    // Remaining = major courses not yet passed and not currently taken (failed ones stay remaining).
    const remainingCourses = await getRemainingCourses(student, records);

    const remainingHours = remainingCourses.reduce(
      (total, course) => total + (course.creditHours || 0),
      0
    );

    // Completed credit hours only count passed courses.
    const completedHours = getPassedRecords(records).reduce((total, record) => {
      return total + (record.course?.creditHours || 0);
    }, 0);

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
        grade: record.grade,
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
async function downloadTranscriptPdf(req, res, next) {
  try {
    const { academicYear } = req.query;

    if (!academicYear) {
      return res.status(400).json({
        message: 'academicYear query parameter is required',
      });
    }

    const student = req.student;

    const records = await AcademicRecord.find({
      student: student._id,
    })
      .populate(
        'course',
        'code name creditHours lectureHours tutorialHours labHours'
      )
      .populate('term', 'academicYear season')
      .lean();

    const yearRecords = records.filter(
      (record) => record.term?.academicYear === academicYear
    );

    const seasonOrder = {
      Winter: 1,
      Spring: 2,
      Summer: 3,
    };

    yearRecords.sort((a, b) => {
      const aOrder = seasonOrder[a.term?.season] || 99;
      const bOrder = seasonOrder[b.term?.season] || 99;
      return aOrder - bOrder;
    });

    const totalCreditHours = yearRecords.reduce(
      (total, record) => total + (record.course?.creditHours || 0),
      0
    );

    const transcriptData = {
      student: {
        fullName: student.fullName,
        email: student.email,
        studentId: student.studentId,
        major: student.major,
      },
      academicYear,
      totalCreditHours,
      terms: yearRecords.map((record) => ({
        season: record.term?.season,
        courses: [
          {
            code: record.course?.code,
            name: record.course?.name,
            creditHours: record.course?.creditHours,
            grade: record.grade,
            status: record.status,
          },
        ],
      })),
    };

    generateTranscriptPdf(res, transcriptData);
  } catch (err) {
    next(err);
  }
}
// Owner: M10 - Requirement 61 - failed and unattended courses as mandatory-course candidates.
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
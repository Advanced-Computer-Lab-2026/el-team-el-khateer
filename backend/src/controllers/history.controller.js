
const User = require('../models/User');
const AcademicRecord = require('../models/AcademicRecord');
const Course = require('../models/Course');
const { generateTranscriptPdf } = require('../services/transcriptPdf');

async function getAcademicHistory(req, res, next) {
  try {
    const { studentId } = req.params;

// Find the requested student using their actual GUC student ID
const student = await User.findOne({
  studentId,
  role: 'student',
})
      .select(
        'fullName email studentId major gpa currentSemester advisor studentType'
      )
      .populate('advisor', 'fullName email');

    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    // Authorization:
    // A student can only view their own history.
    if (
      req.user.role === 'student' &&
      req.user._id.toString() !== student._id.toString()
    ) {
      return res.status(403).json({
        message: 'You can only view your own academic history',
      });
    }

    // An advisor can only view students assigned to them.
    if (
      req.user.role === 'advisor' &&
      (!student.advisor ||
        student.advisor._id.toString() !== req.user._id.toString())
    ) {
      return res.status(403).json({
        message: 'You can only view academic history for your assigned students',
      });
    }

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

    const completedCourseIds = completedRecords.map(
      (record) => record.course._id
    );

    const currentCourseIds = currentRecords.map(
      (record) => record.course._id
    );

    // Find courses belonging to the student's major.
    const majorCourses = await Course.find({
      'majors.major': student.major,
    })
      .select(
        'code name creditHours prerequisites offeringSeasons type faculty majors'
      )
      .populate('prerequisites', 'code name');

    // Remaining courses = major courses that are neither completed nor current.
    const remainingCourses = majorCourses.filter((course) => {
      const isCompleted = completedCourseIds.some(
        (id) => id.toString() === course._id.toString()
      );

      const isCurrent = currentCourseIds.some(
        (id) => id.toString() === course._id.toString()
      );

      return !isCompleted && !isCurrent;
    });

    // Calculate completed credit hours.
    const completedHours = completedRecords.reduce((total, record) => {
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
    const { studentId } = req.params;
    const { academicYear } = req.query;

    if (!academicYear) {
      return res.status(400).json({
        message: 'academicYear query parameter is required',
      });
    }

    const student = await User.findOne({
      studentId,
      role: 'student',
    })
      .select(
        'fullName email studentId major gpa currentSemester advisor studentType'
      )
      .populate('advisor', 'fullName email');

    if (!student) {
      return res.status(404).json({
        message: 'Student not found',
      });
    }

    if (
      req.user.role === 'student' &&
      req.user._id.toString() !== student._id.toString()
    ) {
      return res.status(403).json({
        message: 'You can only download your own transcript',
      });
    }

    if (
      req.user.role === 'advisor' &&
      (!student.advisor ||
        student.advisor._id.toString() !== req.user._id.toString())
    ) {
      return res.status(403).json({
        message: 'You can only download transcripts for your assigned students',
      });
    }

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
module.exports = {
  getAcademicHistory,
  downloadTranscriptPdf,
};
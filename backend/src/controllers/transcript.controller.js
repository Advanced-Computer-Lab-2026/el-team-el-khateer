// Owner: M10 - Requirement 55 - Transcript
const AcademicRecord = require('../models/AcademicRecord');

async function getTranscript(req, res, next) {
  try {
    const { academicYear } = req.query;

    if (!academicYear) {
      return res.status(400).json({
        message: 'academicYear query parameter is required',
      });
    }

    // Student lookup and access rules are handled by middleware/historyAccess.js
    const student = req.student;

    // Get the student's academic records for the selected academic year.
    const records = await AcademicRecord.find({
      student: student._id,
    })
      .populate(
        'course',
        'code name creditHours lectureHours tutorialHours labHours'
      )
      .populate('term', 'academicYear season')
      .lean();

    // Keep only records belonging to the selected academic year.
    const yearRecords = records.filter(
      (record) => record.term?.academicYear === academicYear
    );

    // Group records by term/season.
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

    res.json({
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
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTranscript,
};
const mongoose = require('mongoose');

const User = require('../models/User');

const {
  getWorkflowStatus,
  getBlockingStep,
} = require('../services/workflowStatus');

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function listAdvisingStudents(req, res, next) {
  try {
    const {
      search,
      advisor,
      major,
      workflowStatus,
      blockingStep,
    } = req.query;

    const query = {
      role: 'student',
      studentType: 'advising',
    };

    // Req 51: search by student ID, full name, or GUC email
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');

      query.$or = [
        { studentId: rx },
        { fullName: rx },
        { email: rx },
      ];
    }

    // Req 52: filter by advisor
    if (advisor) {
      if (!mongoose.isValidObjectId(advisor)) {
        return res.json([]);
      }

      query.advisor = advisor;
    }

    // Req 52: filter by major
    if (major) {
      query.major = major;
    }

    const students = await User.find(query)
      .select(
        'fullName email studentId major currentSemester academicStanding advisor isActive updatedAt'
      )
      .populate('advisor', 'fullName email')
      .sort({ studentId: 1 })
      .lean();

    let data = students.map((student) => {
      const status = getWorkflowStatus(student);

      return {
        ...student,
        workflowStatus: status,
        blockingStep: getBlockingStep(status),
        lastUpdate: student.updatedAt,
      };
    });

    // Allow workflow status filtering
    if (workflowStatus) {
      data = data.filter(
        (student) => student.workflowStatus === workflowStatus
      );
    }

    // Allow blocking-step filtering
    if (blockingStep) {
      data = data.filter(
        (student) => student.blockingStep === blockingStep
      );
    }

    res.json(data);
  } catch (err) {
    next(err);
  }
}

// Req 53: view an advising student's details
async function getAdvisingStudent(req, res, next) {
  try {
    const { studentId } = req.params;

    const student = await User.findOne({
      studentId,
      role: 'student',
      studentType: 'advising',
    })
      .select(
        'fullName email studentId studentType faculty major currentSemester studyGroup gpa academicStanding probationCount consecutiveProbationSemesters advisor isActive updatedAt'
      )
      .populate('advisor', 'fullName email')
      .lean();

    if (!student) {
      return res.status(404).json({
        message: 'Advising student not found',
      });
    }

    const workflowStatus = getWorkflowStatus(student);

    res.json({
      ...student,
      workflowStatus,
      blockingStep: getBlockingStep(workflowStatus),
      lastUpdate: student.updatedAt,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listAdvisingStudents,
  getAdvisingStudent,
};
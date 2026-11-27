const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

// The term the draft belongs to: the one running today, otherwise the next one, otherwise the latest.
async function getCurrentTerm() {
  const now = new Date();
  return (
    (await Term.findOne({ termStart: { $lte: now }, termEnd: { $gte: now } })) ||
    (await Term.findOne({ termStart: { $gt: now } }).sort({ termStart: 1 })) ||
    (await Term.findOne().sort({ termStart: -1 }))
  );
}

async function resolveTerm(termId) {
  if (termId) {
    if (!mongoose.isValidObjectId(termId)) throw new HttpError(400, 'Invalid term id');
    const term = await Term.findById(termId);
    if (!term) throw new HttpError(404, 'Academic term not found');
    return term;
  }
  const term = await getCurrentTerm();
  if (!term) throw new HttpError(404, 'No academic term has been set up yet');
  return term;
}

// Accepts the database _id or the student number like 64-10001.
async function findAdvisingStudent(studentId) {
  if (!studentId) throw new HttpError(400, 'studentId is required');
  const student = mongoose.isValidObjectId(studentId)
    ? await User.findById(studentId)
    : await User.findOne({ studentId: String(studentId).trim() });
  if (!student || student.role !== 'student' || student.studentType !== 'advising') {
    throw new HttpError(404, 'Advising student not found');
  }
  return student;
}

function studentInfo(student) {
  return {
    id: student._id,
    fullName: student.fullName,
    studentId: student.studentId,
    major: student.major,
    currentSemester: student.currentSemester,
    isActive: student.isActive,
  };
}

// GET /api/advising-schedules/student/:studentId?termId=
exports.getStudentSchedule = async (req, res, next) => {
  try {
    const student = await findAdvisingStudent(req.params.studentId);
    const term = await resolveTerm(req.query.termId);
    const schedule = await AdvisingSchedule.findOne({ student: student._id, term: term._id });
    res.json({ student: studentInfo(student), term, schedule: schedule || null });
  } catch (err) {
    next(err);
  }
};

// POST /api/advising-schedules   body: { studentId, termId? }   (req 62)
exports.createDraft = async (req, res, next) => {
  try {
    const body = req.body || {};
    const student = await findAdvisingStudent(body.studentId);
    if (!student.isActive) throw new HttpError(400, 'This student account is deactivated');
    const term = await resolveTerm(body.termId);

    // Preferences are optional, so nothing about them is checked here.
    const existing = await AdvisingSchedule.findOne({ student: student._id, term: term._id });
    if (existing) {
      return res.status(409).json({
        message:
          existing.status === 'draft'
            ? 'This student already has an open draft for this term'
            : `This student already has a schedule for this term (status: ${existing.status})`,
        schedule: existing,
      });
    }

    const schedule = await AdvisingSchedule.create({
      student: student._id,
      term: term._id,
      status: 'draft',
      courses: [],
      createdBy: req.user._id,
    });

    res.status(201).json({ student: studentInfo(student), term, schedule });
  } catch (err) {
    if (err.code === 11000) {
      return next(new HttpError(409, 'This student already has a schedule for this term'));
    }
    next(err);
  }
};
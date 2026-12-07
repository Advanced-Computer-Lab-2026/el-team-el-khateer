const mongoose = require('mongoose');
const SchedulingPreference = require('../models/SchedulingPreference');
const User = require('../models/User');
const Term = require('../models/Term');
const { assertBeforeDeadline } = require('../services/termDeadlines'); // M6's deadline guard
const { HttpError } = require('../middleware/errorHandler');

const { DAYS, CATEGORIES } = SchedulingPreference;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// The term the advising deadline applies to: the one running today,
// otherwise the next upcoming one, otherwise the most recent one.
async function getCurrentTerm() {
  const now = new Date();
  return (
    (await Term.findOne({ termStart: { $lte: now }, termEnd: { $gte: now } })) ||
    (await Term.findOne({ termStart: { $gt: now } }).sort({ termStart: 1 })) ||
    (await Term.findOne().sort({ termStart: -1 }))
  );
}

function cleanDays(value, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((d) => !DAYS.includes(d))) {
    throw new HttpError(400, `${field} must be a list of valid days`);
  }
  return [...new Set(value)];
}

function cleanRanges(value, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new HttpError(400, `${field} must be a list`);
  return value.map((r) => {
    if (!r || !TIME.test(r.start) || !TIME.test(r.end) || r.start >= r.end) {
      throw new HttpError(400, `${field}: each range needs a start and an end (HH:MM), start before end`);
    }
    return { start: r.start, end: r.end };
  });
}

function cleanPriority(value) {
  if (value === undefined) return CATEGORIES;
  if (
    !Array.isArray(value) ||
    value.some((c) => !CATEGORIES.includes(c)) ||
    new Set(value).size !== value.length
  ) {
    throw new HttpError(400, 'priorityOrder must list each preference type at most once');
  }
  return value;
}

// GET /api/preferences/me  (req 57)
exports.getMyPreferences = async (req, res, next) => {
  try {
    const preferences = await SchedulingPreference.findOne({ student: req.user._id });
    const term = await getCurrentTerm();
    res.json({ preferences: preferences || null, deadline: term ? term.advisingDeadline : null });
  } catch (err) {
    next(err);
  }
};

// PUT /api/preferences/me  (req 57 - submit the first time, update afterwards, before the advising deadline)
exports.saveMyPreferences = async (req, res, next) => {
  try {
    const term = await getCurrentTerm();
    if (!term) throw new HttpError(404, 'No academic term has been set up yet');
    await assertBeforeDeadline(term._id, 'advising');

    const body = req.body || {};
    const preferredDays = cleanDays(body.preferredDays, 'preferredDays');
    const avoidedDays = cleanDays(body.avoidedDays, 'avoidedDays');
    const desiredDaysOff = cleanDays(body.desiredDaysOff, 'desiredDaysOff');

    if (preferredDays.some((d) => avoidedDays.includes(d))) {
      throw new HttpError(400, 'A day cannot be both preferred and avoided');
    }
    if (desiredDaysOff.some((d) => preferredDays.includes(d))) {
      throw new HttpError(400, 'A desired day off cannot also be a preferred day');
    }

    const data = {
      preferredDays,
      avoidedDays,
      desiredDaysOff,
      preferredTimeRanges: cleanRanges(body.preferredTimeRanges, 'preferredTimeRanges'),
      avoidedTimeRanges: cleanRanges(body.avoidedTimeRanges, 'avoidedTimeRanges'),
      preferredGroups: Array.isArray(body.preferredGroups)
        ? body.preferredGroups.map((g) => String(g).trim()).filter(Boolean)
        : [],
      note: typeof body.note === 'string' ? body.note : '',
      priorityOrder: cleanPriority(body.priorityOrder),
      // SchedulePal (M2): optional, kept as plain text.
      originalText: typeof body.originalText === 'string' ? body.originalText.trim().slice(0, 500) : '',
      parsedByAI: body.parsedByAI === true,
    };

    const preferences = await SchedulingPreference.findOneAndUpdate(
      { student: req.user._id },
      data,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    res.json({ preferences });
  } catch (err) {
    next(err);
  }
};

// GET /api/preferences/student/:studentId  (req 58 - advisor or coordinator)
exports.getStudentPreferences = async (req, res, next) => {
  try {
    const { studentId } = req.params;

    // Accept the database _id or the student number like 64-10001.
    const student = mongoose.isValidObjectId(studentId)
      ? await User.findById(studentId)
      : await User.findOne({ studentId });

    if (!student || student.role !== 'student' || student.studentType !== 'advising') {
      throw new HttpError(404, 'Advising student not found');
    }

    const preferences = await SchedulingPreference.findOne({ student: student._id });

    // No preferences is a normal case: the student still gets a schedule.
    res.json({
      student: {
        id: student._id,
        fullName: student.fullName,
        studentId: student.studentId,
        major: student.major,
        currentSemester: student.currentSemester,
      },
      preferences: preferences || null,
    });
  } catch (err) {
    next(err);
  }
};
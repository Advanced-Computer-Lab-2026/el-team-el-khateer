// Owner: Reem | Sprint 3 feature: Quiz Calendar
// The coordinator enters a quiz once; it appears on the quiz calendar of every student whose
// processed schedule has that course in that term, and each of them gets an in-app notification.
// Edits and cancellations notify the same students again, so there is one official source
// instead of group chats.
const mongoose = require('mongoose');
const Quiz = require('../models/Quiz');
const Term = require('../models/Term');
const Course = require('../models/Course');
const Offering = require('../models/Offering');
const { getCurrentTerm } = require('../services/termService');
const { studentsByCourse, affectedStudents, studentCourses } = require('../services/quizAudience');
const { notifyMany } = require('../services/notificationService');
const { HttpError } = require('../middleware/errorHandler');

const UNI_TZ = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';
const EDITABLE = ['title', 'date', 'startTime', 'endTime', 'room', 'notes'];
const EARLIEST = '08:00';
const LATEST = '20:00';

// ---------- helpers ----------

// 'YYYY-MM-DD' of a moment as seen in the university timezone.
function dateInZone(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: UNI_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(date)
  );
}

// "Sun 20 Dec, 10:00-11:00" for notification messages
function describeWhen(quiz) {
  const [y, m, d] = quiz.date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `${day}, ${quiz.startTime}-${quiz.endTime}`;
}

const termLabel = (term) => `${term.season} ${term.academicYear}`;

function assertId(id, what) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, `Invalid ${what}`);
}

// The term from ?term=..., or the current one.
async function resolveTerm(termId) {
  if (termId) {
    assertId(termId, 'term');
    const term = await Term.findById(termId).lean();
    if (!term) throw new HttpError(404, 'Academic term not found');
    return term;
  }
  const current = await getCurrentTerm();
  if (!current) throw new HttpError(404, 'No academic term has been created yet');
  return current.toObject ? current.toObject() : current;
}

// Only the fields a coordinator may set, trimmed.
function pickFields(body = {}) {
  const out = {};
  for (const key of EDITABLE) {
    if (body[key] !== undefined && body[key] !== null) out[key] = String(body[key]).trim();
  }
  return out;
}

// Rules that need the term or other quizzes (the model checks formats, Fridays and start < end).
async function checkRules(quiz, term) {
  if (Quiz.DATE.test(quiz.date || '')) {
    const teachingStart = dateInZone(term.teachingStart);
    const teachingEnd = dateInZone(term.teachingEnd);
    if (quiz.date < teachingStart || quiz.date > teachingEnd) {
      throw new HttpError(400, `The date must be inside the teaching period (${teachingStart} to ${teachingEnd})`);
    }
    if (quiz.date < dateInZone()) throw new HttpError(400, 'The date cannot be in the past');
  }
  if (Quiz.TIME.test(quiz.startTime || '') && Quiz.TIME.test(quiz.endTime || '')) {
    if (quiz.startTime < EARLIEST || quiz.endTime > LATEST) {
      throw new HttpError(400, `Quizzes must be between ${EARLIEST} and ${LATEST}`);
    }
  }

  // The same course cannot have two quizzes at overlapping times.
  const clash = await Quiz.findOne({
    _id: { $ne: quiz._id },
    term: term._id,
    course: quiz.course,
    date: quiz.date,
    status: 'scheduled',
    startTime: { $lt: quiz.endTime },
    endTime: { $gt: quiz.startTime },
  }).lean();
  if (clash) {
    throw new HttpError(409, `This course already has "${clash.title}" from ${clash.startTime} to ${clash.endTime} that day`);
  }
}

function shape(quiz, extra = {}) {
  const course = quiz.course || {};
  return {
    _id: quiz._id,
    title: quiz.title,
    course: { _id: course._id || course, code: course.code || '', name: course.name || '' },
    term: quiz.term,
    date: quiz.date,
    startTime: quiz.startTime,
    endTime: quiz.endTime,
    room: quiz.room,
    notes: quiz.notes || '',
    status: quiz.status,
    cancelReason: quiz.cancelReason || '',
    cancelledAt: quiz.cancelledAt || null,
    updatedAt: quiz.updatedAt,
    ...extra,
  };
}

const sortQuizzes = (a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime);

// Sends one event to every affected student. Never throws (notify never throws either).
async function notifyStudents(quiz, term, type, extra = {}) {
  try {
    const course = quiz.course && quiz.course.code ? quiz.course : await Course.findById(quiz.course).select('code').lean();
    const students = await affectedStudents(term, quiz.course._id || quiz.course);
    if (!students.length) return 0;
    await notifyMany(
      students,
      type,
      { title: quiz.title, courseCode: course && course.code, when: describeWhen(quiz), room: quiz.room, ...extra },
      { related: { kind: 'quiz', id: String(quiz._id) } }
    );
    return students.length;
  } catch (err) {
    console.error(`[quizzes] could not notify students (${type}):`, err.message);
    return 0;
  }
}

// ---------- GET /api/quizzes/me ----------   (student: my quiz calendar)
async function getMyQuizzes(req, res, next) {
  try {
    const pairs = await studentCourses(req.user);
    if (!pairs.length) return res.json({ scheduleProcessed: false, quizzes: [] });

    const or = pairs.filter((p) => p.courseIds.length).map((p) => ({ term: p.termId, course: { $in: p.courseIds } }));
    const docs = or.length
      ? await Quiz.find({ $or: or }).populate('course', 'code name').lean()
      : [];
    res.json({ scheduleProcessed: true, today: dateInZone(), quizzes: docs.map((q) => shape(q)).sort(sortQuizzes) });
  } catch (err) {
    next(err);
  }
}

// ---------- GET /api/quizzes/courses?term= ----------   (coordinator: course picker)
// The courses offered in the term, with how many students would see a quiz for each.
async function listCourses(req, res, next) {
  try {
    const term = await resolveTerm(req.query.term);
    const offerings = await Offering.find({ term: term._id }).select('course').populate('course', 'code name').lean();
    const courses = offerings.map((o) => o.course).filter(Boolean);
    const counts = await studentsByCourse(term, courses.map((c) => c._id));
    res.json({
      term: { _id: term._id, label: termLabel(term), teachingStart: dateInZone(term.teachingStart), teachingEnd: dateInZone(term.teachingEnd) },
      courses: courses
        .map((c) => ({ _id: c._id, code: c.code, name: c.name, studentCount: (counts.get(String(c._id)) || new Set()).size }))
        .sort((a, b) => a.code.localeCompare(b.code)),
    });
  } catch (err) {
    next(err);
  }
}

// ---------- GET /api/quizzes?term=&course= ----------   (coordinator: all quizzes of a term)
async function listQuizzes(req, res, next) {
  try {
    const term = await resolveTerm(req.query.term);
    const filter = { term: term._id };
    if (req.query.course) {
      assertId(req.query.course, 'course');
      filter.course = req.query.course;
    }
    const docs = await Quiz.find(filter).populate('course', 'code name').lean();
    const counts = await studentsByCourse(term, docs.map((q) => q.course && q.course._id).filter(Boolean));
    res.json({
      term: { _id: term._id, label: termLabel(term) },
      today: dateInZone(),
      quizzes: docs
        .map((q) => shape(q, { studentCount: (counts.get(String(q.course && q.course._id)) || new Set()).size }))
        .sort(sortQuizzes),
    });
  } catch (err) {
    next(err);
  }
}

// ---------- POST /api/quizzes ----------   (coordinator: enter a quiz once)
async function createQuiz(req, res, next) {
  try {
    const { term: termId, course: courseId } = req.body || {};
    if (!termId) throw new HttpError(400, 'Term is required');
    if (!courseId) throw new HttpError(400, 'Course is required');
    assertId(courseId, 'course');
    const term = await resolveTerm(termId);

    if (!(await Offering.exists({ term: term._id, course: courseId }))) {
      throw new HttpError(400, `This course is not offered in ${termLabel(term)}`);
    }

    const quiz = new Quiz({ ...pickFields(req.body), term: term._id, course: courseId, createdBy: req.user._id });
    await quiz.validate(); // format errors first (400 with the field messages)
    await checkRules(quiz, term);
    await quiz.save();
    await quiz.populate('course', 'code name');

    const notified = await notifyStudents(quiz, term, 'QUIZ_SCHEDULED');
    res.status(201).json({ quiz: shape(quiz.toObject(), { studentCount: notified }), notified });
  } catch (err) {
    next(err);
  }
}

// ---------- PUT /api/quizzes/:id ----------   (coordinator: change date / time / room / details)
async function updateQuiz(req, res, next) {
  try {
    assertId(req.params.id, 'quiz');
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) throw new HttpError(404, 'Quiz not found');
    if (quiz.status === 'cancelled') throw new HttpError(409, 'A cancelled quiz cannot be changed');
    const term = await Term.findById(quiz.term).lean();
    if (!term) throw new HttpError(404, 'Academic term not found');

    const before = { date: quiz.date, startTime: quiz.startTime, endTime: quiz.endTime, room: quiz.room };
    Object.assign(quiz, pickFields(req.body), { updatedBy: req.user._id });
    await quiz.validate();
    await checkRules(quiz, term);

    // What students care about. Title / notes edits are saved without a notification.
    const changes = [];
    if (quiz.date !== before.date) changes.push('date');
    if (quiz.startTime !== before.startTime || quiz.endTime !== before.endTime) changes.push('time');
    if (quiz.room !== before.room) changes.push('room');

    await quiz.save();
    await quiz.populate('course', 'code name');
    const notified = changes.length ? await notifyStudents(quiz, term, 'QUIZ_UPDATED', { changes: changes.join(', ') }) : 0;
    const studentCount = (await affectedStudents(term, quiz.course._id)).length;
    res.json({ quiz: shape(quiz.toObject(), { studentCount }), notified, changes });
  } catch (err) {
    next(err);
  }
}

// ---------- PATCH /api/quizzes/:id/cancel ----------   (coordinator: cancel with a reason)
async function cancelQuiz(req, res, next) {
  try {
    assertId(req.params.id, 'quiz');
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) throw new HttpError(404, 'Quiz not found');
    if (quiz.status === 'cancelled') throw new HttpError(409, 'This quiz is already cancelled');
    const term = await Term.findById(quiz.term).lean();
    if (!term) throw new HttpError(404, 'Academic term not found');

    const reason = String((req.body && req.body.reason) || '').trim();
    if (reason.length > 300) throw new HttpError(400, 'Reason must be at most 300 characters');

    quiz.status = 'cancelled';
    quiz.cancelReason = reason;
    quiz.cancelledAt = new Date();
    quiz.updatedBy = req.user._id;
    await quiz.save();
    await quiz.populate('course', 'code name');

    // A quiz that already happened is cancelled quietly (nobody needs to be told).
    const notified = quiz.date >= dateInZone() ? await notifyStudents(quiz, term, 'QUIZ_CANCELLED', { reason }) : 0;
    res.json({ quiz: shape(quiz.toObject()), notified });
  } catch (err) {
    next(err);
  }
}

module.exports = { getMyQuizzes, listCourses, listQuizzes, createQuiz, updateQuiz, cancelQuiz };

// Owner: Reem | Sprint 3 feature: Quiz Clash Response
// A student reports two of their quizzes that overlap. All reports of the same pair of quizzes land on ONE
// clash, and the coordinator answers it ONCE: either a makeup session for one of the quizzes, or no change
// (with a reason). The answer reaches every student who takes both courses, whether they reported it or not,
// and everything stays recorded on the clash.
const mongoose = require('mongoose');
const Quiz = require('../models/Quiz');
const QuizClash = require('../models/QuizClash');
const Term = require('../models/Term');
const { studentsByCourse, studentCourses } = require('../services/quizAudience');
const { notifyMany, notifyRole } = require('../services/notificationService');
const { HttpError } = require('../middleware/errorHandler');

const UNI_TZ = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- helpers ----------

function dateInZone(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: UNI_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(date)
  );
}

// "Sun 20 Dec, 10:00-11:00"
function describeWhen(x) {
  const [y, m, d] = x.date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `${day}, ${x.startTime}-${x.endTime}`;
}

const label = (q) => `${(q.course && q.course.code) || 'a course'} ${q.title}`;
const overlaps = (a, b) =>
  String(a._id) !== String(b._id) && a.date === b.date && a.startTime < b.endTime && b.startTime < a.endTime;
const bothScheduled = (a, b) => a.status === 'scheduled' && b.status === 'scheduled';

function shapeQuiz(q) {
  const course = q.course || {};
  return {
    _id: q._id,
    title: q.title,
    course: { _id: course._id || course, code: course.code || '', name: course.name || '' },
    date: q.date,
    startTime: q.startTime,
    endTime: q.endTime,
    room: q.room,
    status: q.status,
  };
}

// Every quiz on the student's quiz calendar (the same rule as GET /api/quizzes/me).
async function studentQuizzes(user) {
  const pairs = await studentCourses(user);
  const or = pairs.filter((p) => p.courseIds.length).map((p) => ({ term: p.termId, course: { $in: p.courseIds } }));
  if (!or.length) return [];
  return Quiz.find({ $or: or }).populate('course', 'code name').lean();
}

// The students who take BOTH courses of a clash (the ones the answer is for).
async function affectedStudents(clash, quizzes) {
  const term = await Term.findById(clash.term).lean();
  if (!term) return [];
  const [a, b] = quizzes;
  const courseA = String((a.course && a.course._id) || a.course);
  const courseB = String((b.course && b.course._id) || b.course);
  const map = await studentsByCourse(term, [courseA, courseB]);
  const setB = map.get(courseB) || new Set();
  return [...(map.get(courseA) || [])].filter((id) => setB.has(id));
}

// Shared by the student and coordinator views.
function shapeClash(clash, quizzes, extra = {}) {
  const [a, b] = quizzes;
  const makeupQuiz = clash.makeup && quizzes.find((q) => String(q._id) === String(clash.makeup.quiz));
  return {
    _id: clash._id,
    key: clash.key,
    quizzes: quizzes.map(shapeQuiz),
    stillClashing: Boolean(a && b && bothScheduled(a, b) && overlaps(a, b)),
    status: clash.status,
    decision: clash.decision || null,
    makeup: clash.makeup && makeupQuiz ? { ...clash.makeup, quiz: shapeQuiz(makeupQuiz) } : null,
    note: clash.note || '',
    decidedAt: clash.decidedAt || null,
    reportCount: (clash.reports || []).length,
    createdAt: clash.createdAt,
    ...extra,
  };
}

// Same date/time rules as a quiz (see quiz.controller.js), checked against the clash's term.
function checkMakeupSlot(m, term) {
  if (!DATE.test(m.date || '')) throw new HttpError(400, 'Makeup date must look like 2026-12-20');
  if (!TIME.test(m.startTime || '') || !TIME.test(m.endTime || '')) throw new HttpError(400, 'Makeup times must look like 10:00');
  if (m.startTime >= m.endTime) throw new HttpError(400, 'Makeup end time must be after start time');
  if (m.startTime < '08:00' || m.endTime > '20:00') throw new HttpError(400, 'Makeups must be between 08:00 and 20:00');
  const [y, mo, d] = m.date.split('-').map(Number);
  if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() === 5) throw new HttpError(400, 'A makeup cannot be on a Friday');
  if (m.date < dateInZone()) throw new HttpError(400, 'The makeup date cannot be in the past');
  const start = dateInZone(term.teachingStart);
  const end = dateInZone(term.teachingEnd);
  if (m.date < start || m.date > end) throw new HttpError(400, `The makeup must be inside the teaching period (${start} to ${end})`);
  if (!String(m.room || '').trim()) throw new HttpError(400, 'Makeup room is required');
}

// ---------- GET /api/quiz-clashes/me ----------   (student)
// Clashes found automatically on my quiz calendar, whether I reported each one, the coordinator's answer,
// and my makeup sessions (shown on my calendar).
async function getMyClashes(req, res, next) {
  try {
    const quizzes = await studentQuizzes(req.user);
    const byId = new Map(quizzes.map((q) => [String(q._id), q]));
    const me = String(req.user._id);

    // 1. Clashes already recorded for two of my quizzes (any status; an answer stays visible).
    const ids = [...byId.keys()];
    const docs = ids.length
      ? await QuizClash.find({ quizzes: { $in: ids } }).lean()
      : [];
    const recorded = docs.filter((c) => c.quizzes.every((id) => byId.has(String(id))));
    const byKey = new Map(recorded.map((c) => [c.key, c]));

    // 2. Overlaps on my calendar right now that nobody reported yet.
    const scheduled = quizzes.filter((q) => q.status === 'scheduled');
    const detected = [];
    for (let i = 0; i < scheduled.length; i += 1) {
      for (let j = i + 1; j < scheduled.length; j += 1) {
        const a = scheduled[i];
        const b = scheduled[j];
        if (overlaps(a, b) && String(a.term) === String(b.term)) {
          const key = QuizClash.keyOf(a._id, b._id);
          if (!byKey.has(key)) detected.push({ key, quizzes: [a, b] });
        }
      }
    }

    const today = dateInZone();
    const clashes = [
      ...recorded.map((c) => {
        const mine = (c.reports || []).find((r) => String(r.student) === me);
        return shapeClash(c, c.quizzes.map((id) => byId.get(String(id))), {
          reportedByMe: Boolean(mine),
          myMessage: mine ? mine.message : '',
        });
      }),
      ...detected.map((d) => ({
        _id: null,
        key: d.key,
        quizzes: d.quizzes.map(shapeQuiz),
        stillClashing: true,
        status: 'not_reported',
        decision: null,
        makeup: null,
        note: '',
        reportCount: 0,
        reportedByMe: false,
        myMessage: '',
      })),
    ]
      // a past clash nobody reported is just noise
      .filter((c) => c.status !== 'not_reported' || c.quizzes[0].date >= today)
      .sort((x, y) => (x.quizzes[0].date + x.quizzes[0].startTime).localeCompare(y.quizzes[0].date + y.quizzes[0].startTime));

    // Makeup sessions decided for me, as calendar items.
    const makeups = recorded
      .filter((c) => c.status === 'resolved' && c.decision === 'makeup' && c.makeup)
      .map((c) => {
        const original = byId.get(String(c.makeup.quiz));
        return {
          _id: `makeup-${c._id}`,
          makeup: true,
          replaces: String(c.makeup.quiz),
          title: `${original.title} (makeup)`,
          course: shapeQuiz(original).course,
          date: c.makeup.date,
          startTime: c.makeup.startTime,
          endTime: c.makeup.endTime,
          room: c.makeup.room,
          notes: c.note || '',
          status: 'scheduled',
        };
      });

    res.json({ today, clashes, makeups });
  } catch (err) {
    next(err);
  }
}

// ---------- POST /api/quiz-clashes ----------   (student: report two overlapping quizzes)
async function reportClash(req, res, next) {
  try {
    const { quizIds, message } = req.body || {};
    if (!Array.isArray(quizIds) || quizIds.length !== 2) throw new HttpError(400, 'Choose the two quizzes that clash');
    if (!quizIds.every((id) => mongoose.isValidObjectId(id))) throw new HttpError(400, 'Invalid quiz');
    const text = String(message || '').trim();
    if (text.length > 300) throw new HttpError(400, 'Message must be at most 300 characters');

    const mine = new Map((await studentQuizzes(req.user)).map((q) => [String(q._id), q]));
    const [a, b] = quizIds.map((id) => mine.get(String(id)));
    if (!a || !b) throw new HttpError(403, 'You can only report quizzes from your own quiz calendar');
    if (!bothScheduled(a, b)) throw new HttpError(409, 'One of these quizzes was cancelled, so there is no clash');
    if (!overlaps(a, b) || String(a.term) !== String(b.term)) throw new HttpError(400, 'These quizzes do not overlap');

    const key = QuizClash.keyOf(a._id, b._id);
    let clash = await QuizClash.findOne({ key });
    if (clash && clash.status === 'resolved') {
      throw new HttpError(409, 'The coordinator already answered this clash. See the answer on your quiz calendar');
    }
    if (clash && clash.reports.some((r) => String(r.student) === String(req.user._id))) {
      throw new HttpError(409, 'You already reported this clash');
    }

    const isNew = !clash;
    const report = { student: req.user._id, message: text };
    if (isNew) {
      try {
        clash = await QuizClash.create({ term: a.term, quizzes: [a._id, b._id].sort(), key, reports: [report] });
      } catch (err) {
        if (err.code !== 11000) throw err; // two students reported at the same moment: join the other report
        clash = await QuizClash.findOneAndUpdate({ key }, { $push: { reports: report } }, { new: true });
      }
    } else {
      clash.reports.push(report);
      await clash.save();
    }

    // Coordinators hear about a clash once, on its first report (later reports only raise the count).
    if (isNew) {
      await notifyRole(
        'coordinator',
        'QUIZ_CLASH_REPORTED',
        { studentName: req.user.fullName, studentId: req.user.studentId, quizA: label(a), quizB: label(b), when: describeWhen(a) },
        { related: { kind: 'quizClash', id: String(clash._id) } }
      );
    }

    res.status(201).json({ clash: shapeClash(clash.toObject(), [a, b].sort((x, y) => String(x._id).localeCompare(String(y._id))), { reportedByMe: true, myMessage: text }) });
  } catch (err) {
    next(err);
  }
}

// ---------- GET /api/quiz-clashes?status=open|resolved ----------   (coordinator)
async function listClashes(req, res, next) {
  try {
    const status = QuizClash.STATUSES.includes(req.query.status) ? req.query.status : 'open';
    const docs = await QuizClash.find({ status })
      .sort(status === 'open' ? { createdAt: 1 } : { decidedAt: -1 })
      .populate({ path: 'quizzes', populate: { path: 'course', select: 'code name' } })
      .populate('reports.student', 'fullName studentId studentType')
      .lean();

    const clashes = [];
    for (const c of docs) {
      const quizzes = c.quizzes.filter(Boolean);
      if (quizzes.length !== 2) continue; // a quiz was deleted from the database by hand
      const affected = await affectedStudents(c, quizzes);
      clashes.push(
        shapeClash(c, quizzes, {
          affectedCount: affected.length,
          notifiedCount: c.notifiedCount || 0,
          reports: (c.reports || []).map((r) => ({
            student: r.student
              ? { _id: r.student._id, fullName: r.student.fullName, studentId: r.student.studentId, studentType: r.student.studentType }
              : null,
            message: r.message,
            reportedAt: r.reportedAt,
          })),
        })
      );
    }
    const openCount = status === 'open' ? clashes.length : await QuizClash.countDocuments({ status: 'open' });
    res.json({ status, openCount, today: dateInZone(), clashes });
  } catch (err) {
    next(err);
  }
}

// ---------- PATCH /api/quiz-clashes/:id/decision ----------   (coordinator: answer once for everyone)
// body: { decision: 'makeup', makeupFor: quizId, date, startTime, endTime, room, note? }
//    or { decision: 'no_change', note }
async function decideClash(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid clash');
    const clash = await QuizClash.findById(req.params.id);
    if (!clash) throw new HttpError(404, 'Clash not found');
    if (clash.status === 'resolved') throw new HttpError(409, 'This clash was already answered');

    const quizzes = await Quiz.find({ _id: { $in: clash.quizzes } }).populate('course', 'code name').lean();
    if (quizzes.length !== 2) throw new HttpError(409, 'One of the quizzes no longer exists');
    const term = await Term.findById(clash.term).lean();
    if (!term) throw new HttpError(404, 'Academic term not found');

    const body = req.body || {};
    const note = String(body.note || '').trim();
    if (note.length > 500) throw new HttpError(400, 'Note must be at most 500 characters');

    if (body.decision === 'makeup') {
      const moved = quizzes.find((q) => String(q._id) === String(body.makeupFor));
      if (!moved) throw new HttpError(400, 'Choose which of the two quizzes gets the makeup');
      const other = quizzes.find((q) => String(q._id) !== String(body.makeupFor));
      const slot = {
        quiz: moved._id,
        date: String(body.date || '').trim(),
        startTime: String(body.startTime || '').trim(),
        endTime: String(body.endTime || '').trim(),
        room: String(body.room || '').trim(),
      };
      checkMakeupSlot(slot, term);
      // The makeup must not clash again with the quiz the students still take.
      if (other.status === 'scheduled' && overlaps({ ...slot, _id: 'makeup' }, other)) {
        throw new HttpError(400, `The makeup overlaps ${label(other)} (${other.startTime}-${other.endTime}). Pick another time`);
      }
      clash.decision = 'makeup';
      clash.makeup = slot;
    } else if (body.decision === 'no_change') {
      if (!note) throw new HttpError(400, 'Give students a reason when nothing changes');
      clash.decision = 'no_change';
      clash.makeup = undefined;
    } else {
      throw new HttpError(400, 'Choose a decision: makeup or no change');
    }

    clash.note = note;
    clash.status = 'resolved';
    clash.decidedBy = req.user._id;
    clash.decidedAt = new Date();

    // Everyone taking both courses, plus anyone who reported (in case their schedule changed since).
    const affected = await affectedStudents(clash, quizzes);
    const recipients = [...new Set([...affected, ...clash.reports.map((r) => String(r.student))])];
    clash.notifiedCount = recipients.length;
    await clash.save();

    const [a, b] = quizzes;
    const moved = clash.makeup && quizzes.find((q) => String(q._id) === String(clash.makeup.quiz));
    await notifyMany(
      recipients,
      'QUIZ_CLASH_DECISION',
      {
        quizA: label(a),
        quizB: label(b),
        when: describeWhen(a),
        decision: clash.decision,
        makeupQuiz: moved ? label(moved) : '',
        makeupWhen: clash.makeup ? describeWhen(clash.makeup) : '',
        makeupRoom: clash.makeup ? clash.makeup.room : '',
        note,
      },
      { related: { kind: 'quizClash', id: String(clash._id) } }
    );

    res.json({ clash: shapeClash(clash.toObject(), quizzes, { affectedCount: affected.length }), notified: recipients.length });
  } catch (err) {
    next(err);
  }
}

module.exports = { getMyClashes, reportClash, listClashes, decideClash };

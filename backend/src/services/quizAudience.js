// Owner: Reem | Sprint 3 feature: Quiz Calendar
// Who is affected by a quiz, and which quizzes belong to a student.
// Both directions read the PROCESSED schedules only (the same rule as calendar sync, Req 116):
//   - Normal student   -> StudentSchedule (term stored as a name, e.g. "Winter 2026-2027")
//   - Advising student -> AdvisingSchedule (term stored as the Term _id)
const mongoose = require('mongoose');
const StudentSchedule = require('../models/StudentSchedule');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Term = require('../models/Term');

const toId = (v) => new mongoose.Types.ObjectId(String(v));

// The names a StudentSchedule may use for this term: "Winter 2026-2027" (seed data) or "Winter 2026".
function termNames(term) {
  const fromYear = String(term.academicYear || '').split('-')[0];
  return [`${term.season} ${term.academicYear}`, `${term.season} ${fromYear}`];
}

// The reverse: a StudentSchedule term name -> its Term document.
async function findTermByName(name) {
  const match = /^\s*(\w+)\s+(\d{4})(?:\s*-\s*(\d{4}))?\s*$/.exec(String(name || ''));
  if (!match) return null;
  const [, season, fromYear, toYear] = match;
  const academicYear = toYear ? `${fromYear}-${toYear}` : { $regex: `^${fromYear}-` };
  return Term.findOne({ season, academicYear }).lean();
}

/**
 * The _ids of the students whose processed schedule in `term` contains each course.
 * Returns a Map: courseId (string) -> Set of studentId strings.
 */
async function studentsByCourse(term, courseIds) {
  const ids = [...new Set(courseIds.map(String))].map(toId);
  const result = new Map(ids.map((id) => [String(id), new Set()]));
  if (!ids.length) return result;

  const [normal, advising] = await Promise.all([
    StudentSchedule.find({ term: { $in: termNames(term) }, status: 'processed', 'entries.course': { $in: ids } })
      .select('student entries.course')
      .lean(),
    AdvisingSchedule.find({ term: term._id, status: 'processed', 'courses.course': { $in: ids } })
      .select('student courses.course')
      .lean(),
  ]);

  const add = (courseId, studentId) => {
    const set = result.get(String(courseId));
    if (set) set.add(String(studentId));
  };
  normal.forEach((s) => (s.entries || []).forEach((e) => add(e.course, s.student)));
  advising.forEach((s) => (s.courses || []).forEach((c) => add(c.course, s.student)));
  return result;
}

/** The student _ids affected by one course's quiz in a term. */
async function affectedStudents(term, courseId) {
  const map = await studentsByCourse(term, [courseId]);
  return [...(map.get(String(courseId)) || [])];
}

/**
 * Every (term, courses) pair from the student's processed schedules.
 * Returns [{ termId, courseIds: [string] }].
 */
async function studentCourses(user) {
  if (user.studentType === 'advising') {
    const docs = await AdvisingSchedule.find({ student: user._id, status: 'processed' }).select('term courses.course').lean();
    return docs.map((d) => ({ termId: String(d.term), courseIds: (d.courses || []).map((c) => String(c.course)) }));
  }

  const docs = await StudentSchedule.find({ student: user._id, status: 'processed' }).select('term entries.course').lean();
  const pairs = [];
  for (const d of docs) {
    const term = await findTermByName(d.term);
    if (!term) continue;
    pairs.push({ termId: String(term._id), courseIds: (d.entries || []).map((e) => String(e.course)) });
  }
  return pairs;
}

module.exports = { termNames, findTermByName, studentsByCourse, affectedStudents, studentCourses };

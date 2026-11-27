// Owner: M6 - Requirement 70 - Eligible (non-mandatory) courses for an advising student in a term.
// Req 71 (add a course to a draft) uses explainIneligibility below, so the list and the add check can never disagree.
const Course = require('../models/Course');
const Offering = require('../models/Offering');
const AcademicRecord = require('../models/AcademicRecord');
const { getPassedRecords } = require('./remainingCourses');
const { getMandatoryCandidates } = require('./mandatoryCourses');

const idOf = (v) => String(v && v._id ? v._id : v);

// What the rules need to know about the student: passed, current and mandatory course ids.
async function loadEligibilityContext(student) {
  const records = await AcademicRecord.find({ student: student._id })
    .populate('course', 'code name creditHours type')
    .populate('term', 'season academicYear')
    .lean();

  const passedIds = new Set(
    getPassedRecords(records).filter((r) => r.course).map((r) => idOf(r.course))
  );
  const currentIds = new Set(
    records.filter((r) => r.status === 'current' && r.course).map((r) => idOf(r.course))
  );

  const { failed = [], unattended = [] } = await getMandatoryCandidates(student, records);
  const mandatoryIds = new Set([...failed, ...unattended].map((c) => idOf(c)));

  return { records, passedIds, currentIds, mandatoryIds };
}

// The one rule set. Returns null when the course is eligible, otherwise the reason (a short sentence).
// `course.prerequisites` may be ids or populated courses; `offering` is the course's published offering
// in the term (or null/undefined when there is none).
function ineligibleReason(ctx, student, term, course, offering) {
  const id = idOf(course);
  if (!(course.offeringSeasons || []).includes(term.season)) {
    return `${course.code} is not offered in ${term.season}`;
  }
  if (!offering || offering.status !== 'published') {
    return `${course.code} has no published offering in this term`;
  }
  if (!(offering.eligibleGroups || []).some((g) => g.major === student.major)) {
    return `${course.code} is not offered to ${student.major} students`;
  }
  if (ctx.passedIds.has(id)) return `${course.code} is already completed`;
  if (ctx.currentIds.has(id)) return `${course.code} is already being taken this term`;
  if (ctx.mandatoryIds.has(id)) {
    return `${course.code} is mandatory for this student, so it cannot be added as an optional course`;
  }
  const missing = (course.prerequisites || []).filter((p) => !ctx.passedIds.has(idOf(p)));
  if (missing.length) {
    const codes = missing.map((p) => p.code).filter(Boolean);
    return codes.length ? `Prerequisites not met: ${codes.join(', ')}` : 'Prerequisites not met';
  }
  return null;
}

// Same check for a single course (req 71). `course` must have its prerequisites populated with code.
async function explainIneligibility(student, term, course) {
  const ctx = await loadEligibilityContext(student);
  const offering = await Offering.findOne({ course: course._id, term: term._id, status: 'published' })
    .select('status eligibleGroups')
    .lean();
  return { reason: ineligibleReason(ctx, student, term, course, offering), offering };
}

// A course is eligible when:
// - it has a published offering in the term that is open to the student's major,
// - the course is offered in the term's season,
// - the student has not passed it and is not taking it now,
// - every prerequisite is passed,
// - it is not one of the student's mandatory courses (req 61) and not already on the draft.
// Uses the same rules as the add-course check (req 71), so every listed course can be added.
async function getEligibleCourses(student, term, { excludeCourseIds = [] } = {}) {
  const ctx = await loadEligibilityContext(student);
  const excluded = new Set(excludeCourseIds.map(idOf));

  const offerings = await Offering.find({
    term: term._id,
    status: 'published',
    'eligibleGroups.major': student.major,
  })
    .select('course status eligibleGroups')
    .lean();

  const courses = await Course.find({ _id: { $in: offerings.map((o) => o.course) } })
    .select('code name creditHours type offeringSeasons prerequisites majors')
    .populate('prerequisites', 'code name')
    .lean();
  const offeringByCourse = new Map(offerings.map((o) => [idOf(o.course), o]));

  const eligible = [];
  for (const course of courses) {
    const id = idOf(course);
    if (excluded.has(id)) continue;
    if (ineligibleReason(ctx, student, term, course, offeringByCourse.get(id))) continue;

    const majorEntry = (course.majors || []).find((m) => m.major === student.major);
    eligible.push({
      _id: course._id,
      code: course.code,
      name: course.name,
      creditHours: course.creditHours,
      type: course.type,
      recommendedSemester: majorEntry ? majorEntry.recommendedSemester : null,
      prerequisites: (course.prerequisites || []).map((p) => p.code),
      offeringId: offeringByCourse.get(id)._id,
    });
  }

  // Follows the semester progression: earlier recommended semesters first, then by code.
  eligible.sort(
    (a, b) => (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99) || a.code.localeCompare(b.code)
  );
  return eligible;
}

module.exports = { getEligibleCourses, explainIneligibility, ineligibleReason, loadEligibilityContext };

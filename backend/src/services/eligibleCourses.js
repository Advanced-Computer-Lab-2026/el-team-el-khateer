// Owner: M6 - Requirement 70 - Eligible (non-mandatory) courses for an advising student in a term.
const Course = require('../models/Course');
const Offering = require('../models/Offering');
const AcademicRecord = require('../models/AcademicRecord');
const { getPassedRecords } = require('./remainingCourses');
const { getMandatoryCandidates } = require('./mandatoryCourses');

const idOf = (v) => String(v && v._id ? v._id : v);

// A course is eligible when:
// - it has a published offering in the term that is open to the student's major,
// - the course is offered in the term's season,
// - the student has not passed it and is not taking it now,
// - every prerequisite is passed,
// - it is not one of the student's mandatory courses (req 61) and not already on the draft.
// Uses the same rules as the add-course check (req 71), so every listed course can be added.
async function getEligibleCourses(student, term, { excludeCourseIds = [] } = {}) {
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
  const excluded = new Set(excludeCourseIds.map(idOf));

  const offerings = await Offering.find({
    term: term._id,
    status: 'published',
    'eligibleGroups.major': student.major,
  })
    .select('course eligibleGroups')
    .lean();

  const courses = await Course.find({ _id: { $in: offerings.map((o) => o.course) } })
    .select('code name creditHours type offeringSeasons prerequisites majors')
    .populate('prerequisites', 'code name')
    .lean();
  const offeringByCourse = new Map(offerings.map((o) => [idOf(o.course), o]));

  const eligible = [];
  for (const course of courses) {
    const id = idOf(course);
    if (!(course.offeringSeasons || []).includes(term.season)) continue;
    if (passedIds.has(id) || currentIds.has(id)) continue;
    if (mandatoryIds.has(id) || excluded.has(id)) continue;
    if ((course.prerequisites || []).some((p) => !passedIds.has(idOf(p)))) continue;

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

module.exports = { getEligibleCourses };

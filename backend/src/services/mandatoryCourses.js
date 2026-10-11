// Owner: M10 - Requirement 61 - Mandatory-course candidates
const Course = require('../models/Course');
const { isFailingGrade, getFinalGrade } = require('./remainingCourses');

const seasonOrder = { Winter: 1, Spring: 2, Summer: 3 };

// Latest record first: newer academic year, then later season.
function compareRecordsNewestFirst(a, b) {
  const yearA = a.term?.academicYear || '';
  const yearB = b.term?.academicYear || '';
  if (yearA !== yearB) return yearB.localeCompare(yearA);
  return (seasonOrder[b.term?.season] || 0) - (seasonOrder[a.term?.season] || 0);
}

function toCandidate(course, major, reason, lastRecord) {
  const majorEntry = course.majors?.find((m) => m.major === major);
  return {
    _id: course._id,
    code: course.code,
    name: course.name,
    type: course.type,
    creditHours: course.creditHours,
    offeringSeasons: course.offeringSeasons || [],
    recommendedSemester: majorEntry?.recommendedSemester ?? null,
    reason, // 'failed' | 'unattended'
    lastGrade: lastRecord ? getFinalGrade(lastRecord) : null,
    lastTerm: lastRecord?.term
      ? `${lastRecord.term.season} ${lastRecord.term.academicYear}`
      : null,
  };
}

// Mandatory-course candidates for an advising student:
// - failed: the latest completed attempt has a failing grade and the course is not being retaken now.
// - unattended: core/humanities courses of the student's major from a semester before the current one,
//   with no attempt at all.
// Approved mandatory-course removals (reqs 64-69, sprint 2) will be excluded here once they exist.
async function getMandatoryCandidates(student, records) {
  const recordsByCourse = new Map();
  for (const record of records) {
    if (!record.course) continue;
    const id = record.course._id.toString();
    if (!recordsByCourse.has(id)) recordsByCourse.set(id, []);
    recordsByCourse.get(id).push(record);
  }

  const majorCourses = await Course.find({
    'majors.major': student.major,
    type: { $in: ['core', 'huma'] },
  })
    .select('code name type creditHours offeringSeasons majors')
    .lean();

  const failed = [];
  const unattended = [];

  for (const course of majorCourses) {
    const courseRecords = recordsByCourse.get(course._id.toString()) || [];

    if (courseRecords.length === 0) {
      const majorEntry = course.majors.find((m) => m.major === student.major);
      if (majorEntry && student.currentSemester && majorEntry.recommendedSemester < student.currentSemester) {
        unattended.push(toCandidate(course, student.major, 'unattended', null));
      }
      continue;
    }

    if (courseRecords.some((record) => record.status === 'current')) continue;

    const latest = courseRecords
      .filter((record) => record.status === 'completed')
      .sort(compareRecordsNewestFirst)[0];

    if (latest && isFailingGrade(getFinalGrade(latest))) {
      failed.push(toCandidate(course, student.major, 'failed', latest));
    }
  }

  const bySemesterThenCode = (a, b) =>
    (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99) || a.code.localeCompare(b.code);
  failed.sort(bySemesterThenCode);
  unattended.sort(bySemesterThenCode);

  const totalHours = [...failed, ...unattended].reduce(
    (total, course) => total + (course.creditHours || 0),
    0
  );

  return { failed, unattended, totalHours };
}

module.exports = { getMandatoryCandidates };

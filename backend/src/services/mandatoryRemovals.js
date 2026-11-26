// Owner: M10 - requirement 64: the rules for requesting the removal of a mandatory course.
// Pure checks on data the controller loads, so the coordinator pages (65-69) can reuse them.
const { getFinalGrade, isFailingGrade, getPassedRecords } = require('./remainingCourses');

const MAX_HOURS_BEFORE_DEFERRAL = 157; // more than this many completed hours allows a deferral
const MAX_FAILED_FOR_SECOND_MAKEUP = 2; // a second makeup only with one or two failed courses

// CS, Math and Physics courses, by course-code prefix (restricted pairs).
const SUBJECT_OF_PREFIX = {
  CSEN: 'CS',
  CSIS: 'CS',
  MATH: 'Math',
  PHYS: 'Physics',
  PHYSP: 'Physics',
  PHYST: 'Physics',
};

function subjectOf(code) {
  return SUBJECT_OF_PREFIX[String(code || '').split(' ')[0]] || null;
}

const seasonOrder = { Winter: 1, Spring: 2, Summer: 3 };
function newestFirst(a, b) {
  const yearA = a.term?.academicYear || '';
  const yearB = b.term?.academicYear || '';
  if (yearA !== yearB) return yearB.localeCompare(yearA);
  return (seasonOrder[b.term?.season] || 0) - (seasonOrder[a.term?.season] || 0);
}

// Passed credit hours (records need course.creditHours).
function completedHours(records) {
  const seen = new Set();
  let hours = 0;
  for (const record of getPassedRecords(records)) {
    const id = String(record.course._id);
    if (seen.has(id)) continue;
    seen.add(id);
    hours += record.course.creditHours || 0;
  }
  return hours;
}

// Which removal reasons apply to one mandatory course.
//   candidate      - from getMandatoryCandidates ({ _id, code, reason: 'failed'|'unattended', ... })
//   records        - the student's academic records (course populated with creditHours, term populated)
//   failedCount    - number of failed mandatory courses (failed.length)
//   pairOptions    - courses this one could form a restricted pair with ([{ _id, code, name }])
// Returns { evidence, reasons: { [reasonType]: { allowed, detail } } }
function checkReasons(candidate, records, failedCount, pairOptions = []) {
  const courseRecords = records
    .filter((r) => r.course && String(r.course._id) === String(candidate._id) && r.status === 'completed')
    .sort(newestFirst);
  const latest = courseRecords[0] || null;
  const hours = completedHours(records);

  const evidence = {
    finalGrade: latest ? getFinalGrade(latest) : null,
    firstMakeupGrade: latest?.firstMakeupGrade || null,
    secondMakeupGrade: latest?.secondMakeupGrade || null,
    failedCourses: failedCount,
    completedHours: hours,
  };

  const failedTermExam = latest && isFailingGrade(latest.grade);
  const firstMakeup = !candidate || candidate.reason !== 'failed' || !latest
    ? { allowed: false, detail: 'Only for a failed course' }
    : !failedTermExam
      ? { allowed: false, detail: 'The term exam was not failed' }
      : latest.firstMakeupGrade
        ? { allowed: false, detail: `First makeup already taken (${latest.firstMakeupGrade})` }
        : { allowed: true, detail: 'Failed the term exam and has not sat the first makeup yet' };

  let secondMakeup;
  if (candidate.reason !== 'failed' || !latest) {
    secondMakeup = { allowed: false, detail: 'Only for a failed course' };
  } else if (!latest.firstMakeupGrade || !isFailingGrade(latest.firstMakeupGrade)) {
    secondMakeup = { allowed: false, detail: 'Only after failing the first makeup' };
  } else if (latest.secondMakeupGrade) {
    secondMakeup = { allowed: false, detail: `Second makeup already taken (${latest.secondMakeupGrade})` };
  } else if (failedCount < 1 || failedCount > MAX_FAILED_FOR_SECOND_MAKEUP) {
    secondMakeup = {
      allowed: false,
      detail: `A second makeup needs one or two failed courses; the student has ${failedCount}`,
    };
  } else {
    secondMakeup = {
      allowed: true,
      detail: `Failed the first makeup, has ${failedCount} failed course(s) and has not sat the second makeup`,
    };
  }

  const over157 = hours > MAX_HOURS_BEFORE_DEFERRAL
    ? { allowed: true, detail: `${hours} completed hours (more than ${MAX_HOURS_BEFORE_DEFERRAL})` }
    : { allowed: false, detail: `${hours} completed hours; deferral needs more than ${MAX_HOURS_BEFORE_DEFERRAL}` };

  const pairs = subjectOf(candidate.code) ? pairOptions.filter((c) => subjectOf(c.code)) : [];
  const restrictedPair = !subjectOf(candidate.code)
    ? { allowed: false, detail: 'Only for CS, Math or Physics courses' }
    : pairs.length === 0
      ? { allowed: false, detail: 'No other CS, Math or Physics course in this term to pair with' }
      : { allowed: true, detail: 'Select the course it would be taken with' };

  return {
    evidence,
    pairOptions: pairs,
    reasons: {
      first_makeup: firstMakeup,
      second_makeup: secondMakeup,
      over_157_hours: over157,
      restricted_pair: restrictedPair,
    },
  };
}

module.exports = {
  MAX_HOURS_BEFORE_DEFERRAL,
  MAX_FAILED_FOR_SECOND_MAKEUP,
  subjectOf,
  completedHours,
  checkReasons,
};

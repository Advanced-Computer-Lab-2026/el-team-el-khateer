// Owner: M10 - Requirement 61 - Mandatory-course candidates
//               Requirement 63 - select the mandatory courses of a draft schedule
const Course = require('../models/Course');
const Offering = require('../models/Offering');
const AcademicRecord = require('../models/AcademicRecord');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const MandatoryRemovalRequest = require('../models/MandatoryRemovalRequest');
const Term = require('../models/Term');
const { getHoursSummary } = require('./creditHours');
const { HttpError } = require('../middleware/errorHandler');
const { isFailingGrade, getFinalGrade } = require('./remainingCourses');

const seasonOrder = { Winter: 1, Spring: 2, Summer: 3 };

// Req 69: courses whose removal was approved, for terms that have not ended yet.
async function getRemovedCourseIds(studentId) {
  const approved = await MandatoryRemovalRequest.find({ student: studentId, status: 'approved' })
    .select('course term')
    .lean();
  if (approved.length === 0) return new Set();
  const openTerms = await Term.find({ _id: { $in: approved.map((r) => r.term) }, termEnd: { $gte: new Date() } })
    .select('_id')
    .lean();
  const open = new Set(openTerms.map((t) => String(t._id)));
  return new Set(approved.filter((r) => open.has(String(r.term))).map((r) => String(r.course)));
}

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
// Courses with an approved removal (req 69) are left out while the removal's term has not ended.
async function getMandatoryCandidates(student, records) {
  const removedIds = await getRemovedCourseIds(student._id);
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
    if (removedIds.has(course._id.toString())) continue;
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

// ---------------------------------------------------------------------------------------------
// Requirement 63: mandatory courses are selected before other courses and use up the student's
// credit hours. If they use all of the allowed hours, no other course can be added without
// approved (active) extra hours.
// ---------------------------------------------------------------------------------------------

const idOf = (v) => String(v && v._id ? v._id : v);

function requireSemester(student) {
  if (!Number.isFinite(student.currentSemester)) {
    throw new HttpError(400, "This student's current semester is not set, so the allowance cannot be calculated");
  }
}

// Extra hours that count toward this term: approved AND paid or deferred (see ExtraHoursRequest).
async function getActiveExtraHours(studentId, termId) {
  const requests = await ExtraHoursRequest.find({
    student: studentId,
    term: termId,
    status: 'approved',
    settlementStatus: { $in: ExtraHoursRequest.ACTIVE_SETTLEMENT_STATUSES },
  })
    .select('hours')
    .lean();
  return requests.reduce((sum, r) => sum + (r.hours || 0), 0);
}

// The courses of this term's extra-hours requests, split by whether they may be used yet (req 91, 92):
//   active   - approved AND paid or deferred: the courses may go on the schedule
//   awaiting - approved but still unpaid: not usable until the student pays or confirms the deferral
async function getRequestedCourseIds(studentId, termId) {
  const requests = await ExtraHoursRequest.find({ student: studentId, term: termId, status: 'approved' })
    .select('courses.course settlementStatus')
    .lean();
  const active = new Set();
  const awaiting = new Set();
  for (const r of requests) {
    const target = ExtraHoursRequest.ACTIVE_SETTLEMENT_STATUSES.includes(r.settlementStatus) ? active : r.settlementStatus === 'unpaid' ? awaiting : null;
    if (target) for (const c of r.courses) target.add(idOf(c.course));
  }
  return { active, awaiting };
}

// Hours of the draft's courses. `schedule.courses[].course` must be populated with creditHours,
// or `hoursById` must map course id -> credit hours.
function draftHours(schedule, hoursById = new Map()) {
  let mandatory = 0;
  let other = 0;
  for (const entry of schedule.courses || []) {
    const hours = entry.course?.creditHours ?? hoursById.get(idOf(entry.course)) ?? 0;
    if (entry.mandatory) mandatory += hours;
    else other += hours;
  }
  return { mandatory, other, total: mandatory + other };
}

// Everything the mandatory-course step needs for one draft.
//   student  - the advising student (lean User)
//   term     - the schedule's term (lean Term)
//   schedule - the draft (lean AdvisingSchedule, courses.course populated with creditHours)
// Returns { candidates, hours } where each candidate says whether it can be selected this term
// and whether it is already selected on the draft.
async function getMandatorySelection(student, term, schedule) {
  requireSemester(student);
  const records = await AcademicRecord.find({ student: student._id })
    .populate('course', 'code name creditHours type')
    .populate('term', 'season academicYear')
    .lean();

  // TODO (req 69, feature/mandatory-removal-details-decision): leave out approved removals.
  const { failed, unattended } = await getMandatoryCandidates(student, records);
  const all = [...failed, ...unattended];

  const offerings = await Offering.find({
    course: { $in: all.map((c) => c._id) },
    term: term._id,
    status: 'published',
    'eligibleGroups.major': student.major,
  })
    .select('course')
    .lean();
  const offeringByCourse = new Map(offerings.map((o) => [idOf(o.course), o._id]));

  const onDraft = new Map((schedule.courses || []).map((e) => [idOf(e.course), e]));

  const candidates = all.map((c) => {
    const entry = onDraft.get(idOf(c._id));
    let notSelectableReason = null;
    if (!c.offeringSeasons.includes(term.season)) {
      notSelectableReason = `Not offered in ${term.season}`;
    } else if (!offeringByCourse.has(idOf(c._id))) {
      notSelectableReason = 'No published offering for this term';
    }
    return {
      ...c,
      offering: offeringByCourse.get(idOf(c._id)) || null,
      selectable: !notSelectableReason,
      notSelectableReason,
      selected: Boolean(entry && entry.mandatory),
    };
  });

  const extraHours = await getActiveExtraHours(student._id, term._id);
  const used = draftHours(schedule);
  const summary = getHoursSummary(student, { selectedHours: used.total, extraHours });

  return {
    candidates,
    hours: {
      ...summary,
      mandatory: used.mandatory,
      other: used.other,
      limit: summary.allowed + summary.extra,
    },
  };
}

// Used by the "add a non-mandatory course" action (req 71): mandatory courses come first, and the
// new course must fit in the allowed + active extra hours. Returns an error message, or null.
//   schedule.courses[].course may be populated or plain ids; the course hours are looked up here.
async function checkNonMandatoryAdd(student, term, schedule, course) {
  // Without a current semester there is no allowance to check against; keep the old behaviour.
  if (!term || !Number.isFinite(student.currentSemester)) return null;
  const { candidates } = await getMandatorySelection(
    student,
    term,
    { courses: schedule.courses.map((e) => ({ course: idOf(e.course), mandatory: e.mandatory })) }
  );
  const onDraft = new Set(schedule.courses.filter((e) => e.mandatory).map((e) => idOf(e.course)));
  const missing = candidates.filter((c) => c.selectable && !onDraft.has(idOf(c._id)));
  if (missing.length) {
    return `Select the mandatory courses first: ${missing.map((c) => c.code).join(', ')}`;
  }

  const ids = schedule.courses.map((e) => idOf(e.course));
  const courses = await Course.find({ _id: { $in: ids } }).select('creditHours').lean();
  const hoursById = new Map(courses.map((c) => [idOf(c._id), c.creditHours || 0]));
  const used = draftHours(schedule, hoursById).total;
  const extraHours = await getActiveExtraHours(student._id, term._id);
  const summary = getHoursSummary(student, { selectedHours: used, extraHours });
  const limit = summary.allowed + summary.extra;

  // Req 91/92: a course that goes beyond the standard allowance is one of the extra-hours courses, so it must
  // be a course of an approved request that is paid or deferred (the extra hours alone are not enough).
  if (used + (course.creditHours || 0) > summary.allowed) {
    const { active, awaiting } = await getRequestedCourseIds(student._id, term._id);
    if (!active.has(idOf(course._id))) {
      return awaiting.has(idOf(course._id))
        ? `${course.code} needs extra hours that are approved but not paid or deferred yet. The student must pay or confirm the next installment first.`
        : `${course.code} goes beyond the standard allowance (${summary.allowed} hours) and is not a course of an approved, paid or deferred extra-hours request.`;
    }
  }

  if (used + (course.creditHours || 0) > limit) {
    const left = Math.max(0, limit - used);
    return (
      `${course.code} (${course.creditHours} CH) does not fit: ${used} of ${limit} hours are already used ` +
      `(${left} left). More courses need approved extra hours.`
    );
  }
  return null;
}

module.exports = { getMandatoryCandidates, getRemovedCourseIds, getActiveExtraHours, getRequestedCourseIds, getMandatorySelection, checkNonMandatoryAdd };

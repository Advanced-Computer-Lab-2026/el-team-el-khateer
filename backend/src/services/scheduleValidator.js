// Owner: M6 - Requirement 79 - every validation issue of an advising student's draft schedule.
// Returns ALL issues at once (it never stops at the first one), so the advisor can fix them together.
const Course = require('../models/Course');
const Offering = require('../models/Offering');
const AcademicRecord = require('../models/AcademicRecord');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const { getPassedRecords } = require('./remainingCourses');
const { getMandatoryCandidates, getRequestedCourseIds } = require('./mandatoryCourses');
const { getHoursSummary } = require('./creditHours');

// The checks, in the order they are shown.
const CHECKS = {
  MANDATORY: 'missing_mandatory_course',
  SLOTS: 'missing_required_slot',
  PREREQUISITES: 'unmet_prerequisite',
  UNPUBLISHED: 'unpublished_offering',
  CLASH: 'timetable_clash',
  CAPACITY: 'capacity',
  CREDIT_HOURS: 'credit_hours',
};

const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const idOf = (v) => String(v && v._id ? v._id : v);
const courseRef = (course) => (course ? { _id: course._id, code: course.code, name: course.name } : null);
const slotText = (s) => `${s.type} group ${s.groupNumber ?? '?'} (${s.day} ${s.startTime}-${s.endTime})`;

// Missing mandatory courses: failed/unattended courses (req 61) that are offered this season but not on the draft.
async function checkMandatory({ student, term, records, draftIds }, issues) {
  const { failed = [], unattended = [] } = await getMandatoryCandidates(student, records);
  for (const c of [...failed, ...unattended]) {
    if (draftIds.has(idOf(c))) continue;
    if (!(c.offeringSeasons || []).includes(term.season)) continue; // cannot be taken this term
    const why = c.reason === 'failed' ? 'was failed' : 'has not been taken yet';
    issues.push({
      check: CHECKS.MANDATORY,
      course: courseRef(c),
      message: `${c.code} is mandatory (${why}) but is not in the draft`,
    });
  }
}

// Every slot type the offering has (lecture / tutorial / lab) must have one chosen slot.
function checkSlots({ entries }, issues) {
  for (const { entry, course, offering } of entries) {
    if (!offering) continue; // reported by the offering check
    const offered = new Set((offering.slots || []).map((s) => s.type));
    const chosen = new Set((entry.slots || []).map((s) => s.type));
    for (const type of SLOT_TYPES) {
      if (offered.has(type) && !chosen.has(type)) {
        issues.push({
          check: CHECKS.SLOTS,
          course: courseRef(course),
          message: `${course.code} has no ${type} slot selected`,
        });
      }
    }
  }
}

function checkPrerequisites({ entries, passedIds }, issues) {
  for (const { course } of entries) {
    const missing = (course.prerequisites || []).filter((p) => !passedIds.has(idOf(p)));
    if (missing.length) {
      issues.push({
        check: CHECKS.PREREQUISITES,
        course: courseRef(course),
        message: `${course.code} needs ${missing.map((p) => p.code).join(', ')}, which the student has not passed`,
      });
    }
  }
}

function checkOfferings({ entries, term }, issues) {
  for (const { entry, course, offering } of entries) {
    let problem = null;
    if (!offering) problem = 'has no offering';
    else if (idOf(offering.term) !== idOf(term)) problem = 'is linked to an offering of another term';
    else if (offering.status !== 'published') problem = 'has an offering that is not published yet';
    if (problem) {
      issues.push({ check: CHECKS.UNPUBLISHED, course: courseRef(course || entry), message: `${course ? course.code : 'A course'} ${problem}` });
    }
  }
}

// Two chosen slots on the same day whose times overlap.
function checkClashes({ entries }, issues) {
  const chosen = [];
  for (const { entry, course } of entries) {
    for (const slot of entry.slots || []) chosen.push({ slot, course });
  }
  for (let i = 0; i < chosen.length; i += 1) {
    for (let j = i + 1; j < chosen.length; j += 1) {
      const a = chosen[i];
      const b = chosen[j];
      if (a.slot.day !== b.slot.day) continue;
      if (a.slot.startTime < b.slot.endTime && b.slot.startTime < a.slot.endTime) {
        issues.push({
          check: CHECKS.CLASH,
          course: courseRef(a.course),
          message: `${a.course.code} ${slotText(a.slot)} clashes with ${b.course.code} ${slotText(b.slot)}`,
        });
      }
    }
  }
}

// A chosen slot must still exist on the offering and must not be over its capacity.
function checkCapacity({ entries }, issues) {
  for (const { entry, course, offering } of entries) {
    if (!offering) continue;
    for (const chosen of entry.slots || []) {
      const slot = (offering.slots || []).find((s) => idOf(s) === idOf(chosen.slotId));
      if (!slot) {
        issues.push({
          check: CHECKS.CAPACITY,
          course: courseRef(course),
          message: `${course.code} ${slotText(chosen)} no longer exists in the offering`,
        });
      } else if (slot.assignedCount > slot.maxCapacity) {
        issues.push({
          check: CHECKS.CAPACITY,
          course: courseRef(course),
          message: `${course.code} ${slotText(chosen)} is over capacity (${slot.assignedCount} / ${slot.maxCapacity})`,
        });
      }
    }
  }
}

// Selected hours may not exceed the allowance plus extra hours that are approved and active (paid or deferred).
async function checkCreditHours({ student, term, entries }, issues) {
  const selectedHours = entries.reduce((sum, { course }) => sum + ((course && course.creditHours) || 0), 0);
  const approved = await ExtraHoursRequest.find({ student: student._id, term: term._id, status: 'approved' })
    .select('hours settlementStatus')
    .lean();
  const active = approved.filter((r) => ExtraHoursRequest.ACTIVE_SETTLEMENT_STATUSES.includes(r.settlementStatus));
  const extraHours = active.reduce((sum, r) => sum + r.hours, 0);
  const awaitingPayment = approved.length > active.length;

  let summary;
  try {
    summary = getHoursSummary(student, { selectedHours, extraHours });
  } catch {
    issues.push({ check: CHECKS.CREDIT_HOURS, course: null, message: 'The student has no current semester, so the allowed hours cannot be checked' });
    return null;
  }

  if (summary.overBy > 0) {
    const extraText = extraHours ? ` + ${extraHours} approved extra` : '';
    const waiting = awaitingPayment ? ' An approved extra-hours request is still waiting for payment.' : '';
    issues.push({
      check: CHECKS.CREDIT_HOURS,
      course: null,
      message: `${selectedHours} credit hours selected, but only ${summary.allowed}${extraText} are allowed (${summary.overBy} over).${waiting}`,
    });
  } else if (selectedHours > summary.allowed) {
    // Req 91/92: hours above the standard allowance must come with a course of an approved request that is
    // paid or deferred, not just with extra hours that happen to be active.
    const { active } = await getRequestedCourseIds(student._id, term._id);
    if (!entries.some(({ course }) => active.has(idOf(course)))) {
      issues.push({
        check: CHECKS.CREDIT_HOURS,
        course: null,
        message: `${selectedHours} credit hours selected, more than the standard ${summary.allowed}, but no course of an approved, paid or deferred extra-hours request is on the schedule.`,
      });
    }
  }
  return summary;
}

async function validateSchedule(schedule, student, term) {
  const courseIds = (schedule.courses || []).map((c) => c.course);
  const offeringIds = (schedule.courses || []).map((c) => c.offering).filter(Boolean);

  const [courses, offerings, records] = await Promise.all([
    Course.find({ _id: { $in: courseIds } })
      .select('code name creditHours prerequisites')
      .populate('prerequisites', 'code name')
      .lean(),
    Offering.find({ _id: { $in: offeringIds } }).select('term status slots').lean(),
    AcademicRecord.find({ student: student._id })
      .populate('course', 'code name creditHours type')
      .populate('term', 'season academicYear')
      .lean(),
  ]);

  const courseById = new Map(courses.map((c) => [idOf(c), c]));
  const offeringById = new Map(offerings.map((o) => [idOf(o), o]));
  const entries = (schedule.courses || [])
    .map((entry) => ({
      entry,
      course: courseById.get(idOf(entry.course)),
      offering: entry.offering ? offeringById.get(idOf(entry.offering)) : null,
    }))
    .filter((e) => e.course); // a deleted catalogue course cannot be checked

  const ctx = {
    student,
    term,
    records,
    entries,
    draftIds: new Set(courseIds.map(idOf)),
    passedIds: new Set(getPassedRecords(records).filter((r) => r.course).map((r) => idOf(r.course))),
  };

  const issues = [];
  await checkMandatory(ctx, issues);
  checkSlots(ctx, issues);
  checkPrerequisites(ctx, issues);
  checkOfferings(ctx, issues);
  checkClashes(ctx, issues);
  checkCapacity(ctx, issues);
  const hours = await checkCreditHours(ctx, issues);

  const order = Object.values(CHECKS);
  issues.sort((a, b) => order.indexOf(a.check) - order.indexOf(b.check));

  return { valid: issues.length === 0, issueCount: issues.length, issues, hours };
}

module.exports = { validateSchedule, CHECKS };

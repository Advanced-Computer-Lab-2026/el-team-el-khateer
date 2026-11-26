// Owner: M10 - requirements 103-107 and 108. Every graduation-plan rule lives here, so the plan
// endpoints (create, update, submit) and the exit-exam request (108) all use the same placement logic.
//
// A plan has exactly three Term Slots: the next upcoming Winter, Spring and Summer terms. They come from
// the Term collection (academic year + season); when a coming term has not been created yet its labels are
// derived from the term sequence Winter -> Spring -> Summer -> next year's Winter.
//
// Rules for placing a remaining course (req 103):
//   - season:   a course goes only in a season it is offered in (Course.offeringSeasons)
//   - prereqs:  a prerequisite that is also remaining must be in an EARLIER term slot
//   - hours:    each slot stays within the student's standard allowance (creditHours.js) or the
//               separately approved extra-hours total for that term
//   - exit exam: an approved exit exam covers the single failed course, which then needs no term
// Rule violations are errors and are rejected on every save. A missing course is only "incomplete":
// a draft may be incomplete, but a plan can only be submitted (107) when nothing is missing.
const Term = require('../models/Term');
const AcademicRecord = require('../models/AcademicRecord');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const ExitExamRequest = require('../models/ExitExamRequest');
const { HttpError } = require('../middleware/errorHandler');
const { getAllowance } = require('./creditHours');
const {
  getRemainingCourses,
  getPassedRecords,
  isFailingGrade,
  getFinalGrade,
} = require('./remainingCourses');
const { SUMMER_MAX_HOURS, REQUIRED_ELECTIVES } = require('./extraHoursRules');

const SEQUENCE = ['Winter', 'Spring', 'Summer'];
const idOf = (v) => String(v && v._id ? v._id : v);

// ---------------------------------------------------------------------------------------------
// Term slots
// ---------------------------------------------------------------------------------------------

function startYearOf(academicYear) {
  return Number(String(academicYear).split('-')[0]);
}
const yearLabel = (startYear) => `${startYear}-${startYear + 1}`;

// Winter -> Spring -> Summer (same academic year) -> next academic year's Winter.
function stepTerm({ season, startYear }, direction) {
  const i = SEQUENCE.indexOf(season);
  const j = i + direction;
  if (j >= SEQUENCE.length) return { season: SEQUENCE[0], startYear: startYear + 1 };
  if (j < 0) return { season: SEQUENCE[SEQUENCE.length - 1], startYear: startYear - 1 };
  return { season: SEQUENCE[j], startYear };
}

// The three Term Slots, in date order. `term` is the Term document when the admin has created it.
async function getTermSlots(now = new Date()) {
  const terms = await Term.find().sort({ termStart: 1 }).lean();
  if (terms.length === 0) {
    throw new HttpError(409, 'No academic term has been set up yet, so the plan has no terms to assign courses to');
  }

  // The reference is the latest term that has started (running or just finished). If every term is still
  // in the future, the slots start at the earliest one.
  const started = terms.filter((t) => new Date(t.termStart) <= now);
  const reference = started.length
    ? started[started.length - 1]
    : stepTerm({ season: terms[0].season, startYear: startYearOf(terms[0].academicYear) }, -1);
  let cursor = { season: reference.season, startYear: startYearOf(reference.academicYear) };

  const slots = [];
  for (let index = 0; index < 3; index += 1) {
    cursor = stepTerm(cursor, 1);
    const academicYear = yearLabel(cursor.startYear);
    const term = terms.find((t) => t.season === cursor.season && t.academicYear === academicYear) || null;
    slots.push({
      index,
      season: cursor.season,
      academicYear,
      label: `${cursor.season} ${academicYear}`,
      term, // null when the term has not been created yet
    });
  }
  return slots;
}

// Per slot: the credit-hour limit. Standard allowance (the Summer limit is the Summer maximum) plus the
// extra hours approved for that term. Extra hours that were refunded or cancelled do not count.
async function getSlotLimits(student, slots) {
  let allowance;
  try {
    allowance = getAllowance(student);
  } catch {
    throw new HttpError(409, "This student's current semester is not set, so the credit-hour limit cannot be calculated");
  }

  const termIds = slots.filter((s) => s.term).map((s) => s.term._id);
  const requests = termIds.length
    ? await ExtraHoursRequest.find({
        student: student._id,
        term: { $in: termIds },
        status: 'approved',
        settlementStatus: { $nin: ['refunded', 'cancelled'] },
      })
        .select('term hours')
        .lean()
    : [];

  return slots.map((slot) => {
    const base = slot.season === 'Summer' ? Math.min(allowance.allowed, SUMMER_MAX_HOURS) : allowance.allowed;
    const extra = slot.term
      ? requests.filter((r) => idOf(r.term) === idOf(slot.term._id)).reduce((sum, r) => sum + (r.hours || 0), 0)
      : 0;
    return { index: slot.index, standard: base, extra, limit: base + extra };
  });
}

// ---------------------------------------------------------------------------------------------
// The student's courses
// ---------------------------------------------------------------------------------------------

// Remaining courses that were failed: still remaining AND the last finished attempt has a failing final grade.
function findFailedRemaining(records, remaining) {
  const termStart = (r) => (r.term && r.term.termStart ? new Date(r.term.termStart).getTime() : 0);
  const lastAttempt = new Map();
  for (const r of records) {
    if (r.status !== 'completed') continue;
    const id = idOf(r.course);
    const previous = lastAttempt.get(id);
    if (!previous || termStart(r) >= termStart(previous)) lastAttempt.set(id, r);
  }
  return remaining
    .filter((c) => {
      const attempt = lastAttempt.get(idOf(c._id));
      return attempt && isFailingGrade(getFinalGrade(attempt));
    })
    .map((c) => ({
      _id: c._id,
      code: c.code,
      name: c.name,
      creditHours: c.creditHours,
      offeringSeasons: c.offeringSeasons,
      failedGrade: getFinalGrade(lastAttempt.get(idOf(c._id))),
    }));
}

// Everything the rules need about the student's courses.
async function loadStudentCourses(student) {
  const records = (
    await AcademicRecord.find({ student: student._id })
      .populate('course', '_id code name creditHours type')
      .populate('term', 'termStart')
      .lean()
  ).filter((r) => r.course);

  const remaining = await getRemainingCourses(student, records);
  const failed = findFailedRemaining(records, remaining);

  // Only REQUIRED_ELECTIVES electives are needed to graduate (the same rule as the extra-hours check),
  // so the plan asks for the electives still needed, not for every elective in the catalogue.
  const electivesDone = new Set(
    [...getPassedRecords(records), ...records.filter((r) => r.status === 'current')]
      .filter((r) => r.course.type === 'elective')
      .map((r) => idOf(r.course))
  ).size;
  const electivesNeeded = Math.max(0, REQUIRED_ELECTIVES - electivesDone);

  return { remaining, failed, electivesNeeded };
}

// ---------------------------------------------------------------------------------------------
// Exit exam
// ---------------------------------------------------------------------------------------------

// The approved exit-exam request that covers the student's single remaining failed course, or null.
async function findApprovedExitExam(student, failed) {
  if (failed.length !== 1) return null;
  return ExitExamRequest.findOne({ student: student._id, course: failed[0]._id, status: 'approved' })
    .sort({ decidedAt: -1 })
    .lean();
}

// Checks an exit-exam request chosen by the advisor. Returns the request, or throws.
async function resolveExitExam(student, data, requestId) {
  const request = await ExitExamRequest.findOne({ _id: requestId, student: student._id }).lean();
  if (!request) throw new HttpError(400, 'Exit-exam request not found for this student');
  if (request.status !== 'approved') {
    throw new HttpError(400, `The exit-exam request for ${request.courseCode} is ${request.status}, not approved`);
  }
  const covers = data.failed.length === 1 && idOf(data.failed[0]._id) === idOf(request.course);
  if (!covers) {
    throw new HttpError(
      400,
      `The approved exit exam for ${request.courseCode} no longer applies: it must cover the student's only remaining failed course`
    );
  }
  return request;
}

// ---------------------------------------------------------------------------------------------
// Checking a plan
// ---------------------------------------------------------------------------------------------

// assignment: Map(courseId -> slot index). exitCourseId: the course an exit exam stands in for, or null.
// Returns { errors, incomplete, termHours, missing }:
//   errors     rule violations - the plan cannot be saved with these
//   incomplete what is still missing - fine for a draft, blocks submission
//   termHours  [{ index, hours, limit, standard, extra }]
//   missing    remaining courses still without a term (the exit-exam course is not missing)
function checkPlan({ remaining, electivesNeeded }, slots, limits, assignment, exitCourseId = null) {
  const errors = [];
  const incomplete = [];
  const byId = new Map(remaining.map((c) => [idOf(c._id), c]));
  const exitId = exitCourseId ? idOf(exitCourseId) : null;

  const termHours = limits.map((l) => ({ ...l, hours: 0 }));

  for (const [courseId, slotIndex] of assignment) {
    const course = byId.get(courseId);
    const slot = slots[slotIndex];
    if (!course) {
      errors.push('A course in the plan is not one of the student\'s remaining courses');
      continue;
    }
    if (courseId === exitId) {
      errors.push(`${course.code} is covered by the exit exam, so it cannot also be placed in a term`);
    }
    if (!course.offeringSeasons.includes(slot.season)) {
      errors.push(`${course.code} is not offered in ${slot.season}, so it cannot go in ${slot.label}`);
    }
    termHours[slotIndex].hours += course.creditHours || 0;

    for (const pre of course.prerequisites || []) {
      const preId = idOf(pre);
      if (!byId.has(preId) || preId === exitId) continue; // passed, being taken now, or covered by the exit exam
      if (!assignment.has(preId)) {
        incomplete.push(`${course.code} needs its prerequisite ${pre.code} placed in an earlier term`);
      } else if (assignment.get(preId) >= slotIndex) {
        errors.push(
          `${course.code} must come after its prerequisite ${pre.code}: ${pre.code} is in ${slots[assignment.get(preId)].label}, ${course.code} in ${slot.label}`
        );
      }
    }
  }

  for (const t of termHours) {
    if (t.hours > t.limit) {
      errors.push(
        `${slots[t.index].label} has ${t.hours} credit hours, above its limit of ${t.limit}` +
          (t.extra ? ` (${t.standard} standard + ${t.extra} approved extra)` : '')
      );
    }
  }

  const required = remaining.filter((c) => c.type !== 'elective' && idOf(c._id) !== exitId);
  const missing = required.filter((c) => !assignment.has(idOf(c._id)));
  if (missing.length) {
    incomplete.push(`${missing.length} remaining course${missing.length === 1 ? '' : 's'} not assigned: ${missing.map((c) => c.code).join(', ')}`);
  }
  const electivesPlaced = [...assignment.keys()].filter((id) => byId.get(id) && byId.get(id).type === 'elective').length;
  if (electivesPlaced < electivesNeeded) {
    const n = electivesNeeded - electivesPlaced;
    incomplete.push(`${n} more elective${n === 1 ? '' : 's'} must be chosen and assigned (${electivesNeeded} still needed to graduate)`);
  }

  return {
    errors: [...new Set(errors)],
    incomplete: [...new Set(incomplete)],
    termHours,
    missing: missing.map((c) => ({ _id: c._id, code: c.code, name: c.name })),
  };
}

// Turns the request body's terms into a Map(courseId -> slot index). Throws 400 on a bad body.
// body.terms: [{ season, academicYear, courseIds: [..] }] - the three Term Slots; a slot may be left out.
function parseAssignment(body, slots) {
  const assignment = new Map();
  const terms = body && body.terms;
  if (terms === undefined) return assignment;
  if (!Array.isArray(terms)) throw new HttpError(400, 'terms must be a list of term slots');

  const seenSlots = new Set();
  for (const t of terms) {
    const slot = slots.find((s) => t && s.season === t.season && s.academicYear === t.academicYear);
    if (!slot) {
      throw new HttpError(
        400,
        `${t && t.season} ${t && t.academicYear} is not one of the plan's terms (${slots.map((s) => s.label).join(', ')})`
      );
    }
    if (seenSlots.has(slot.index)) throw new HttpError(400, `${slot.label} appears more than once`);
    seenSlots.add(slot.index);

    const ids = t.courseIds === undefined ? [] : t.courseIds;
    if (!Array.isArray(ids)) throw new HttpError(400, 'courseIds must be a list');
    for (const raw of ids) {
      const id = String(raw);
      if (assignment.has(id)) throw new HttpError(400, 'A course cannot be placed in more than one term');
      assignment.set(id, slot.index);
    }
  }
  return assignment;
}

// The plan's terms in the stored format, from an assignment.
function buildTerms(remaining, slots, assignment) {
  const byId = new Map(remaining.map((c) => [idOf(c._id), c]));
  return slots.map((slot) => ({
    season: slot.season,
    academicYear: slot.academicYear,
    courses: [...assignment]
      .filter(([, index]) => index === slot.index)
      .map(([id]) => byId.get(id))
      .filter(Boolean)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((c) => ({ course: c._id, code: c.code, name: c.name, creditHours: c.creditHours })),
  }));
}

// The assignment stored on a plan, mapped onto the CURRENT slots (a stored term that is no longer one of
// the three slots is dropped, so an old plan is re-checked against the terms that are upcoming now).
function assignmentOfPlan(plan, slots) {
  const assignment = new Map();
  for (const t of plan.terms || []) {
    const slot = slots.find((s) => s.season === t.season && s.academicYear === t.academicYear);
    if (!slot) continue;
    for (const c of t.courses || []) assignment.set(idOf(c.course), slot.index);
  }
  return assignment;
}

// ---------------------------------------------------------------------------------------------
// Can a course still be placed? (req 108: an exit exam is only for a course that cannot be)
// ---------------------------------------------------------------------------------------------

// The earliest slot a course could go in, using the same rules as a plan: an offered season, the course's
// own hours within the slot limit, and every remaining prerequisite placed in an earlier slot.
// Returns { placeable, slot, reason }.
function findEarliestPlacement(course, { remaining }, slots, limits) {
  const byId = new Map(remaining.map((c) => [idOf(c._id), c]));
  const memo = new Map();

  function earliest(c, visiting) {
    const id = idOf(c._id);
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) return { slot: null, reason: `${c.code} and its prerequisites depend on each other` };
    visiting.add(id);

    let from = 0;
    let blocker = null;
    for (const pre of c.prerequisites || []) {
      const preCourse = byId.get(idOf(pre));
      if (!preCourse) continue; // already passed or being taken
      const result = earliest(preCourse, visiting);
      if (result.slot === null) {
        blocker = { slot: null, reason: `its prerequisite ${preCourse.code} cannot be placed (${result.reason})` };
        break;
      }
      from = Math.max(from, result.slot + 1);
    }
    visiting.delete(id);

    let result = blocker;
    if (!result) {
      const offered = c.offeringSeasons.filter((s) => slots.some((slot) => slot.season === s));
      if (offered.length === 0) {
        result = { slot: null, reason: `${c.code} is not offered in Winter, Spring or Summer terms` };
      } else {
        const slot = slots.find(
          (s) => s.index >= from && c.offeringSeasons.includes(s.season) && (c.creditHours || 0) <= limits[s.index].limit
        );
        if (slot) result = { slot: slot.index, reason: null };
        else if (from > 0) {
          result = {
            slot: null,
            reason: `its prerequisites cannot be placed before ${slots[from - 1].label}, and no later term offers ${c.code} within the hour limit`,
          };
        } else {
          result = { slot: null, reason: `${c.code} is not offered in any of ${slots.map((s) => s.label).join(', ')} within the hour limit` };
        }
      }
    }
    memo.set(id, result);
    return result;
  }

  const result = earliest(course, new Set());
  return { placeable: result.slot !== null, slot: result.slot, reason: result.reason };
}

module.exports = {
  SEQUENCE,
  getTermSlots,
  getSlotLimits,
  loadStudentCourses,
  findFailedRemaining,
  findApprovedExitExam,
  resolveExitExam,
  checkPlan,
  parseAssignment,
  buildTerms,
  assignmentOfPlan,
  findEarliestPlacement,
  idOf,
};

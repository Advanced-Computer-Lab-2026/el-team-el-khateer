// Owner: M7 - requirements 21, 25, 26, 27. Rules shared by the offering and course controllers.
const Offering = require('../models/Offering');
const Term = require('../models/Term');
const StandardGroup = require('../models/StandardGroup');
const StudentSchedule = require('../models/StudentSchedule');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const { HttpError } = require('../middleware/errorHandler');

const norm = (text) => String(text == null ? '' : text).trim().toLowerCase();
const idOf = (v) => String(v && v._id ? v._id : v);

// StudentSchedule.term is the text "Winter 2026-2027", while offerings point at the Term document.
const termLabel = (term) => `${term.season} ${term.academicYear}`;

// Two slots clash when they are on the same day and their times overlap ("08:30" strings compare correctly).
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const slotLabel = (s) => `${s.type} group ${s.groupNumber}, ${s.day} ${s.startTime}-${s.endTime}`;

// ---------- Where is an offering (or one of its slots) used? ----------

// Everything that points at the offering, or at one of its slots when `slot` is given:
//   assigned          - students counted on the slot(s) by Offering.slots.assignedCount
//   templates         - Standard Group templates that contain the offering / slot
//   standardSchedules - Standard Schedules (StudentSchedule) with the course in the offering's term
//   advisingSchedules - Advising Schedules with this offering / slot
async function findUsage(offering, slot = null) {
  const slots = slot ? [slot] : offering.slots || [];
  const termDoc = offering.term && offering.term.season
    ? offering.term
    : await Term.findById(offering.term).lean();

  const assigned = slots.reduce((sum, s) => sum + (s.assignedCount || 0), 0);

  const templateFilter = { 'entries.offering': offering._id };
  if (slot) templateFilter.entries = { $elemMatch: { offering: offering._id, slotIds: slot._id } };
  const templates = await StandardGroup.find(templateFilter).select('major semester studyGroup status').lean();

  let standardSchedules = 0;
  if (termDoc) {
    const filter = { term: termLabel(termDoc), 'entries.course': offering.course };
    if (slot) {
      // Standard Schedule slots carry no slot id, so they are matched by what the student sees.
      filter.entries = {
        $elemMatch: {
          course: offering.course,
          slots: {
            $elemMatch: {
              type: slot.type,
              day: slot.day,
              startTime: slot.startTime,
              endTime: slot.endTime,
              location: slot.room,
            },
          },
        },
      };
    }
    standardSchedules = await StudentSchedule.countDocuments(filter);
  }

  const advisingFilter = slot
    ? { courses: { $elemMatch: { offering: offering._id, 'slots.slotId': slot._id } } }
    : { 'courses.offering': offering._id };
  const advisingSchedules = await AdvisingSchedule.countDocuments(advisingFilter);

  return { assigned, templates, standardSchedules, advisingSchedules };
}

const templateName = (t) => `${t.major} semester ${t.semester} group ${t.studyGroup} (${t.status})`;
// A short list: the first few names and how many more there are.
const templateList = (templates, max = 3) =>
  templates.slice(0, max).map(templateName).join('; ') +
  (templates.length > max ? ` and ${templates.length - max} more` : '');

// A readable list of where the usage was found, e.g. "3 assigned students; 2 Standard Schedules".
function describeUsage(usage) {
  const parts = [];
  if (usage.assigned > 0) parts.push(`${usage.assigned} assigned student(s)`);
  if (usage.standardSchedules > 0) parts.push(`${usage.standardSchedules} Standard Schedule(s)`);
  if (usage.advisingSchedules > 0) parts.push(`${usage.advisingSchedules} Advising Schedule(s)`);
  if (usage.templates.length > 0) {
    parts.push(`Standard Group template(s) ${templateList(usage.templates)}`);
  }
  return parts.join('; ');
}

const isUsed = (usage) =>
  usage.assigned > 0 || usage.standardSchedules > 0 || usage.advisingSchedules > 0 || usage.templates.length > 0;

// Req 26. Throws a 409 that says what still uses the offering / slot.
async function assertDeletable(offering, slot = null) {
  const usage = await findUsage(offering, slot);
  if (isUsed(usage)) {
    const what = slot ? `Slot ${slotLabel(slot)}` : 'This offering';
    throw new HttpError(
      409,
      `${what} cannot be deleted because it is still used: ${describeUsage(usage)}. Move or remove these assignments first.`
    );
  }
}

// ---------- Req 27: unpublish ----------

// Unpublishing is blocked when an active or processed schedule uses the offering: any Standard Schedule or
// Advising Schedule (draft, ready for review or processed) for this course in this term, or a published
// Standard Group template that contains it. Returns { canUnpublish, reason, usage }.
async function validateUnpublish(offeringOrId) {
  const offering =
    offeringOrId && offeringOrId.slots
      ? offeringOrId
      : await Offering.findById(offeringOrId).populate('course', 'code').populate('term', 'season academicYear');
  if (!offering) throw new HttpError(404, 'Offering not found');

  const usage = await findUsage(offering);
  const published = usage.templates.filter((t) => t.status === 'published');
  const blocking = {
    standardSchedules: usage.standardSchedules,
    advisingSchedules: usage.advisingSchedules,
    templates: published,
  };

  const parts = [];
  if (blocking.standardSchedules > 0) parts.push(`${blocking.standardSchedules} Standard Schedule(s)`);
  if (blocking.advisingSchedules > 0) parts.push(`${blocking.advisingSchedules} Advising Schedule(s)`);
  if (published.length > 0) {
    parts.push(`published Standard Group template(s) ${templateList(published)}`);
  }
  if (parts.length === 0) return { canUnpublish: true, usage };

  const code = offering.course && offering.course.code ? `${offering.course.code} ` : '';
  return {
    canUnpublish: false,
    usage,
    reason: `Cannot unpublish ${code}offering: it is used by ${parts.join('; ')}.`,
  };
}

// ---------- Req 22 / 25: timetable conflicts ----------

// Throws a 409 when a slot of `offering` (a Mongoose document, possibly with unsaved changes) would create
// a timetable conflict:
//  - inside the offering: two slots in the same room at overlapping times;
//  - against the other offerings of the same term: same room, or a shared instructor, at overlapping times.
// Pass `onlySlotId` to check just one slot (used when updating a single slot); otherwise every slot is checked.
async function checkOfferingConflicts(offering, { onlySlotId = null } = {}) {
  const mine = offering.slots;
  const toCheck = onlySlotId ? mine.filter((s) => idOf(s._id) === String(onlySlotId)) : mine;

  for (const a of toCheck) {
    for (const b of mine) {
      if (a === b || idOf(a._id) === idOf(b._id)) continue;
      if (norm(a.room) === norm(b.room) && overlaps(a, b)) {
        throw new HttpError(
          409,
          `Room ${a.room} is used twice at the same time (${slotLabel(a)} and ${slotLabel(b)})`
        );
      }
    }
  }

  const others = await Offering.find({ term: offering.term, _id: { $ne: offering._id } }).populate('course', 'code');
  const myInstructors = (offering.instructors || []).map(norm).filter(Boolean);

  for (const other of others) {
    const code = other.course ? other.course.code : 'another course';
    const sharedInstructor = (other.instructors || []).some((n) => myInstructors.includes(norm(n)));

    for (const a of toCheck) {
      for (const b of other.slots) {
        if (!overlaps(a, b)) continue;
        if (norm(a.room) === norm(b.room)) {
          throw new HttpError(409, `Room ${a.room} is already used by ${code} (${slotLabel(b)})`);
        }
        if (sharedInstructor) {
          throw new HttpError(
            409,
            `An instructor of this offering already teaches ${code} at that time (${slotLabel(b)})`
          );
        }
      }
    }
  }
}

// ---------- Req 21: delete a course ----------

// Where a catalogue course is referenced besides prerequisites. Returns a list of readable strings.
async function findCourseUsage(courseId) {
  const where = [];

  const offerings = await Offering.find({ course: courseId }).populate('term', 'season academicYear').lean();
  if (offerings.length) {
    where.push(`${offerings.length} Course Offering(s) (${offerings.map((o) => (o.term ? termLabel(o.term) : 'unknown term')).join(', ')})`);
  }

  const standardSchedules = await StudentSchedule.countDocuments({ 'entries.course': courseId });
  if (standardSchedules) where.push(`${standardSchedules} Standard Schedule(s)`);

  const advisingSchedules = await AdvisingSchedule.countDocuments({ 'courses.course': courseId });
  if (advisingSchedules) where.push(`${advisingSchedules} Advising Schedule(s)`);

  const templates = await StandardGroup.find({ 'entries.course': courseId }).select('major semester studyGroup status').lean();
  if (templates.length) where.push(`Standard Group template(s) ${templateList(templates)}`);

  return where;
}

module.exports = {
  termLabel,
  overlaps,
  slotLabel,
  findUsage,
  describeUsage,
  assertDeletable,
  validateUnpublish,
  checkOfferingConflicts,
  findCourseUsage,
};

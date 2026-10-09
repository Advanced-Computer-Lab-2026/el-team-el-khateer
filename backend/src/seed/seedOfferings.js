// Run with: node src/seed/seedOfferings.js (from /backend)
//
// Seeds one published Offering per course per term (for the terms whose season the course runs in).
//
// Every course gets GROUP_COUNT parallel groups of each class it needs (2 contact hours = 1 slot,
// the same rule seedSchedules.js uses). Slots are numbered so that group g of a course owns
// groupNumbers g, g + GROUP_COUNT, g + 2 * GROUP_COUNT, ... of each type.
//
// Placement guarantee: for every major + semester cohort, the group-g slots of all its courses
// never clash with each other. So each cohort has at least GROUP_COUNT complete, clash-free
// timetables (A, B, C), and mixing slots across groups gives the scheduler even more options.
//
// All times use the fixed teaching slots from StudentSchedule.TIME_SLOTS.
require('dotenv').config();
const mongoose = require('mongoose');
const Offering = require('../models/Offering');
const Course = require('../models/Course');
const Term = require('../models/Term');
const StudentSchedule = require('../models/StudentSchedule');

const GROUP_COUNT = 3;
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const CAPACITY = { lecture: 120, tutorial: 30, lab: 25 };

const { DAYS, TIME_SLOTS } = StudentSchedule;

// Every (day, time slot) pair of the week.
const POSITIONS = DAYS.flatMap((day) => TIME_SLOTS.map((t) => ({ day, ...t })));
const positionKey = (p) => `${p.day}-${p.slot}`;

// Small seeded random generator, so every run produces the same offerings.
function seededRandom(key) {
  let seed = [...key].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, rand) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Number of weekly slots a course needs of each type.
const sessionsOf = (course, type) => Math.floor((course[`${type}Hours`] || 0) / 2);

// Rooms are handed out per (day, time slot) so two classes never share a room at the same time.
function roomAllocator() {
  const used = new Map();
  return (position, type) => {
    const key = positionKey(position);
    const n = (used.get(key) || 0) + 1;
    used.set(key, n);
    if (type === 'lecture') return `H${n}`;
    if (type === 'lab') return `C7.${200 + n}`;
    return `C3.${100 + n}`;
  };
}

function buildTermOfferings(term, courses) {
  const rand = seededRandom(`${term.academicYear}-${term.season}`);
  const nextRoom = roomAllocator();

  // Cohorts that take each course this term, e.g. ['CS-1', 'DMET-1'].
  const cohortsOf = (course) => course.majors.map((m) => `${m.major}-${m.recommendedSemester}`);

  // occupied[group][cohort] = Set of position keys already used by that cohort's group.
  const occupied = Array.from({ length: GROUP_COUNT }, () => new Map());
  const occupiedFor = (group, cohort) => {
    if (!occupied[group].has(cohort)) occupied[group].set(cohort, new Set());
    return occupied[group].get(cohort);
  };

  // Courses shared by more cohorts are the most constrained, so place them first.
  const ordered = shuffle(courses, rand).sort((a, b) => cohortsOf(b).length - cohortsOf(a).length);

  // Each semester's group gets a day off (shared by CS and DMET, which share most courses),
  // so the group timetables have a free day. Used only while another day still has room.
  const dayOffOf = (cohort, group) => DAYS[(Number(cohort.split('-')[1]) * 2 + group) % DAYS.length];

  return ordered.map((course) => {
    const cohorts = cohortsOf(course);
    const slots = [];

    for (let group = 0; group < GROUP_COUNT; group++) {
      // Days this group of the course already meets on, to spread its classes over the week.
      const courseDays = new Set();
      const daysOff = new Set(cohorts.map((c) => dayOffOf(c, group)));

      for (const type of SLOT_TYPES) {
        for (let session = 0; session < sessionsOf(course, type); session++) {
          const isFree = (p) => cohorts.every((c) => !occupiedFor(group, c).has(positionKey(p)));
          const free = shuffle(POSITIONS, rand).filter(isFree);
          const position =
            free.find((p) => !daysOff.has(p.day) && !courseDays.has(p.day)) ||
            free.find((p) => !daysOff.has(p.day)) ||
            free[0];

          if (!position) {
            throw new Error(
              `No free time slot left for ${course.code} ${type} (group ${group + 1}) in ` +
                `${term.season} ${term.academicYear}`
            );
          }

          cohorts.forEach((c) => occupiedFor(group, c).add(positionKey(position)));
          courseDays.add(position.day);

          slots.push({
            type,
            groupNumber: group + 1 + session * GROUP_COUNT,
            day: position.day,
            startTime: position.startTime,
            endTime: position.endTime,
            room: nextRoom(position, type),
            maxCapacity: CAPACITY[type],
            assignedCount: 0,
          });
        }
      }
    }

    return {
      course: course._id,
      term: term._id,
      status: 'published',
      eligibleGroups: course.majors.map((m) => ({ major: m.major, semester: m.recommendedSemester })),
      slots,
    };
  });
}

async function seedOfferings() {
  console.log('⏳ Starting Offering seeding...');

  const terms = await Term.find({});
  const courses = await Course.find({});

  if (terms.length === 0 || courses.length === 0) {
    throw new Error('Prerequisite data missing: Please run seedTerms.js and seedCourses.js first.');
  }

  let createdCount = 0;
  let updatedCount = 0;
  let slotCount = 0;

  for (const term of terms) {
    const termCourses = courses.filter((c) => c.offeringSeasons && c.offeringSeasons.includes(term.season));

    for (const data of buildTermOfferings(term, termCourses)) {
      // Replace the slots wholesale so old slot _ids never linger.
      const result = await Offering.updateOne({ course: data.course, term: data.term }, { $set: data }, { upsert: true });
      if (result.upsertedCount > 0) createdCount++;
      else if (result.modifiedCount > 0) updatedCount++;
      slotCount += data.slots.length;
    }
  }

  console.log(`✅ Seeding complete! Created: ${createdCount}, Updated: ${updatedCount}, Slots: ${slotCount}`);
}

if (require.main === module) {
  mongoose
    .connect(process.env.MONGO_URI || 'mongodb://localhost:27017/acl_db')
    .then(seedOfferings)
    .then(() => mongoose.disconnect())
    .catch(async (err) => {
      console.error('❌ Error seeding offerings:', err.message);
      await mongoose.disconnect();
      process.exit(1);
    });
}

module.exports = seedOfferings;

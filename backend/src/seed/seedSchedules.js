// Run with: npm run seed:schedules (from /backend)
//
// Seeds standard groups (with their timetables), normal students' schedules
// (copied from their group), and advising students' schedules.
// Every timetable has 1 or 2 days off and uses the fixed time slots.

require('dotenv').config();

const mongoose = require('mongoose');

const User = require('../models/User');
const Course = require('../models/Course');
const Term = require('../models/Term');
const StudentSchedule = require('../models/StudentSchedule');
const StandardGroup = require('../models/StandardGroup');

// Winter 2026-2027 from seedTerms.js
const TERM_ACADEMIC_YEAR = '2026-2027';
const TERM_SEASON = 'Winter';

const { DAYS, TIME_SLOTS } = StudentSchedule;

// Study groups created for every major + semester that has normal students
// (e.g. 1-A, 1-B, 1-C)
const GROUP_LETTERS = ['A', 'B', 'C'];

/**
 * Small seeded random generator, so every run of the seed produces the same timetables.
 */
function seededRandom(key) {
  let seed = [...key].reduce(
    (h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0,
    7
  );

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

function location(type, rand) {
  if (type === 'lecture') {
    return `H${1 + Math.floor(rand() * 19)}`;
  }

  if (type === 'tutorial') {
    return `C3.${101 + Math.floor(rand() * 20)}`;
  }

  return `C7.${201 + Math.floor(rand() * 15)}`;
}

/**
 * Builds a timetable for a list of courses. 2 contact hours = 1 slot.
 *
 * - 1 or 2 days off
 * - classes are handed to the teaching days round-robin
 * - every teaching day gets at least one class
 * - a course's lecture / tutorial / lab land on different days
 * - every class sits in one of the fixed time slots, with no clashes
 */
function buildTimetable(courses, key) {
  const rand = seededRandom(key);

  const classes = [];

  for (const course of courses) {
    for (const type of ['lecture', 'tutorial', 'lab']) {
      const count = Math.floor((course[`${type}Hours`] || 0) / 2);

      for (let i = 0; i < count; i++) {
        classes.push({ course, type });
      }
    }
  }

  let daysOff = rand() < 0.5 ? 1 : 2;

  if (DAYS.length - daysOff > classes.length) {
    daysOff = DAYS.length - classes.length;
  }

  if (classes.length > (DAYS.length - daysOff) * TIME_SLOTS.length) {
    daysOff = 1;
  }

  if (classes.length > (DAYS.length - daysOff) * TIME_SLOTS.length) {
    throw new Error(
      `Too many classes (${classes.length}) to fit in a week for ${key}`
    );
  }

  const offDays = shuffle(DAYS, rand).slice(0, daysOff);

  const teachingDays = shuffle(
    DAYS.filter((d) => !offDays.includes(d)),
    rand
  );

  const freeSlots = Object.fromEntries(
    teachingDays.map((d) => [d, shuffle(TIME_SLOTS, rand)])
  );

  const entries = new Map(
    courses.map((c) => [
      String(c._id),
      {
        course: c._id,
        slots: [],
      },
    ])
  );

  classes.forEach(({ course, type }, i) => {
    const day = teachingDays[i % teachingDays.length];
    const slot = freeSlots[day].pop();

    entries.get(String(course._id)).slots.push({
      type,
      day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      location: location(type, rand),
    });
  });

  return [...entries.values()];
}

/**
 * Days of the week with no classes in a timetable.
 */
function daysOffOf(entries) {
  const used = new Set(
    entries.flatMap((e) => e.slots.map((s) => s.day))
  );

  return DAYS.filter((d) => !used.has(d));
}

/**
 * Courses recommended for a major + semester.
 */
function semesterCourses(major, semester) {
  return Course.find({
    majors: {
      $elemMatch: {
        major,
        recommendedSemester: semester,
      },
    },
  }).sort({ code: 1 });
}

/**
 * Seeds standard groups and normal students' schedules.
 */
async function seedStandardGroups(termId, termKey) {
  console.log('Seeding standard groups and normal student schedules...');

  const students = await User.find({
    role: 'student',
    studentType: 'normal',
  }).sort({ studentId: 1 });

  const combos = [
    ...new Map(
      students.map((s) => [
        `${s.major}-${s.currentSemester}`,
        s,
      ])
    ).values(),
  ].map((s) => ({
    major: s.major,
    semester: s.currentSemester,
  }));

  for (const { major, semester } of combos) {
    const courses = await semesterCourses(major, semester);

    if (!courses.length) {
      throw new Error(
        `No courses found for ${major} semester ${semester}`
      );
    }

    // Every group of a major + semester takes the same courses,
    // at different times.
    const groups = [];

    for (const letter of GROUP_LETTERS) {
      const studyGroup = `${semester}-${letter}`;

      const group = await StandardGroup.create({
        term: termId,
        major,
        semester,
        studyGroup,
        entries: buildTimetable(
          courses,
          `${termKey}-${major}-${studyGroup}`
        ),
        status: 'published',
      });

      groups.push(group);

      console.log(
        `Group: ${major} ${studyGroup} | Courses: ${courses.length} | Days off: ${daysOffOf(
          group.entries
        ).join(', ')}`
      );
    }

    // Each normal student gets a copy of their study group's timetable.
    for (const student of students.filter(
      (s) =>
        s.major === major &&
        s.currentSemester === semester
    )) {
      const group =
        groups.find(
          (g) => g.studyGroup === student.studyGroup
        ) || groups[0];

      await StudentSchedule.create({
        student: student._id,
        studentType: 'normal',
        term: termId,
        status: 'processed',
        group: group._id,
        entries: group.entries.map((e) => ({
          course: e.course,
          slots: e.slots,
        })),
      });

      console.log(
        `Student: ${student.fullName} | Group: ${major} ${group.studyGroup} | Status: processed`
      );
    }
  }
}

/**
 * Seeds advising students' schedules.
 */
async function seedAdvisingSchedules(termId, termKey) {
  console.log('Seeding advising schedules...');

  const advisingStudentsData = [
    { id: '64-10001', status: 'processed' }, // Omar Hassan
    { id: '64-10005', status: 'processed' }, // Mariam Samir
    { id: '64-10007', status: 'processed' }, // Hana Ibrahim
    { id: '64-10009', status: 'processed' }, // Laila Magdy

    { id: '64-10002', status: 'ready_for_review' }, // Sara Mostafa
    { id: '64-10004', status: 'ready_for_review' }, // Nour Khaled
    { id: '64-10008', status: 'ready_for_review' }, // Karim Fathy

    { id: '64-10003', status: 'draft' }, // Youssef Adel
    { id: '64-10006', status: 'draft' }, // Ahmed Tarek
    { id: '64-10010', status: 'draft' }, // Ziad Nabil
  ];

  for (const data of advisingStudentsData) {
    const user = await User.findOne({
      studentId: data.id,
    });

    if (!user) {
      throw new Error(
        `User not found for studentId: ${data.id}`
      );
    }

    // Pick courses.
    let courseCodes = [];

    const isDraft = data.status === 'draft';
    const numCourses = isDraft ? 3 : 5;

    // 1. Courses from current semester.
    const currentSemCourses = await Course.find({
      majors: {
        $elemMatch: {
          recommendedSemester: user.currentSemester,
          major: user.major,
        },
      },
    });

    courseCodes = currentSemCourses
      .map((c) => c.code)
      .slice(0, numCourses - 1);

    // 2. Add a retake or elective if not enough.
    if (courseCodes.length < numCourses - 1) {
      const otherCourses = await Course.find({
        majors: {
          $elemMatch: {
            major: user.major,
          },
        },
      }).limit(numCourses - 1 - courseCodes.length);

      courseCodes.push(
        ...otherCourses.map((c) => c.code)
      );
    }

    // 3. Add one retake from a previous semester.
    const prevCourses = await Course.find({
      majors: {
        $elemMatch: {
          recommendedSemester: {
            $lt: user.currentSemester,
          },
          major: user.major,
        },
      },
    });

    if (prevCourses.length > 0) {
      courseCodes.push(prevCourses[0].code);
    }

    // Rule 6: Dedupe course codes.
    courseCodes = [...new Set(courseCodes)];

    const courses = [];

    for (const code of courseCodes) {
      const course = await Course.findOne({ code });

      if (!course) {
        throw new Error(
          `Course not found for code: ${code}`
        );
      }

      courses.push(course);
    }

    const entries = buildTimetable(
      courses,
      `${termKey}-${data.id}`
    );

    // Rule 3: For drafts, deterministically remove one slot
    // (a lab if possible) so the schedule is incomplete.
    if (isDraft) {
      const perDay = {};

      entries.forEach((e) =>
        e.slots.forEach(
          (s) =>
            (perDay[s.day] = (perDay[s.day] || 0) + 1)
        )
      );

      const all = entries.flatMap((entry) =>
        entry.slots.map((slot, index) => ({
          entry,
          slot,
          index,
        }))
      );

      const removable = ({ slot }) =>
        perDay[slot.day] > 1;

      const pick =
        all.find(
          (x) =>
            x.slot.type === 'lab' &&
            removable(x)
        ) || all.find(removable);

      if (pick) {
        pick.entry.slots.splice(pick.index, 1);
      }
    }

    // Rule 7: Use .create for validation.
    await StudentSchedule.create({
      student: user._id,
      studentType: 'advising',
      term: termId,
      status: data.status,
      entries,
    });

    // Summary for this student.
    const totalSlots = entries.reduce(
      (sum, e) => sum + e.slots.length,
      0
    );

    console.log(
      `Student: ${user.fullName} | Status: ${data.status} | Courses: ${entries.length} | Slots: ${totalSlots} | Days off: ${daysOffOf(
        entries
      ).join(', ')}`
    );
  }

  console.log('Advising schedules seeded successfully.');
}

async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    /*
     * The Term model uses:
     *   academicYear + season
     *
     * Other models reference the term using its ObjectId.
     * Therefore we must resolve the Winter 2026-2027 term first.
     */
    const term = await Term.findOne({
      academicYear: TERM_ACADEMIC_YEAR,
      season: TERM_SEASON,
    });

    if (!term) {
      throw new Error(
        `Term not found: ${TERM_SEASON} ${TERM_ACADEMIC_YEAR}`
      );
    }

    const termId = term._id;
    const termKey = `${TERM_SEASON} ${TERM_ACADEMIC_YEAR}`;

    console.log(`Using term: ${termKey} (${termId})`);

    // Re-runnable: clear this term's schedules and the groups
    // this seed creates.
    await StudentSchedule.deleteMany({
      term: termId,
    });

    const normalStudents = await User.find(
      {
        role: 'student',
        studentType: 'normal',
      },
      'major currentSemester'
    );

    for (const s of normalStudents) {
      await StandardGroup.deleteMany({
        term: termId,
        major: s.major,
        semester: s.currentSemester,
        studyGroup: {
          $in: GROUP_LETTERS.map(
            (l) => `${s.currentSemester}-${l}`
          ),
        },
      });
    }

    await seedStandardGroups(termId, termKey);
    await seedAdvisingSchedules(termId, termKey);

    console.log('Schedules seeding complete.');
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seed();
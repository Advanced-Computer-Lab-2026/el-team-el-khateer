// Run with: npm run seed:schedules (from /backend)
//
// Seeds:
// - standard groups with their timetables
// - normal students' schedules copied from their group
// - advising students' schedules
//
// StandardGroup entries reference the existing Offering documents.
// StudentSchedule keeps its existing { course, slots } structure.

require('dotenv').config();

const mongoose = require('mongoose');

const User = require('../models/User');
const Course = require('../models/Course');
const Term = require('../models/Term');
const Offering = require('../models/Offering');
const StudentSchedule = require('../models/StudentSchedule');
const StandardGroup = require('../models/StandardGroup');

const TERM_NAME = 'Winter 2026-2027';
const GROUP_LETTERS = ['A', 'B', 'C'];

const { DAYS, TIME_SLOTS } = StudentSchedule;

/**
 * Small seeded random generator.
 * Every run with the same key produces the same result.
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

/**
 * Shuffle an array using the seeded random generator.
 */
function shuffle(items, rand) {
  const copy = [...items];

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

/**
 * Converts an Offering slot into the older StudentSchedule slot format.
 *
 * Offering:
 * {
 *   type,
 *   groupNumber,
 *   day,
 *   startTime,
 *   endTime,
 *   room
 * }
 *
 * StudentSchedule:
 * {
 *   type,
 *   day,
 *   startTime,
 *   endTime,
 *   location
 * }
 */
function studentSlotFromOffering(slot) {
  return {
    type: slot.type,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    location: slot.room,
  };
}

/**
 * Returns true if two slots occupy the same day/time.
 */
function clashes(a, b) {
  return (
    a.day === b.day &&
    a.startTime === b.startTime &&
    a.endTime === b.endTime
  );
}

/**
 * Returns all course offerings for the selected term.
 */
async function getOfferingsForCourses(courses, termId) {
  const courseIds = courses.map((course) => course._id);

  const offerings = await Offering.find({
    term: termId,
    course: { $in: courseIds },
  });

  const byCourse = new Map();

  for (const offering of offerings) {
    byCourse.set(String(offering.course), offering);
  }

  for (const course of courses) {
    if (!byCourse.has(String(course._id))) {
      throw new Error(
        `No offering found for course ${course.code} in ${TERM_NAME}`
      );
    }
  }

  return byCourse;
}

/**
 * Builds a timetable using real Offering slots.
 *
 * The scheduler:
 * - uses all available teaching days while solving
 * - prefers the standard group's matching groupNumber
 * - never requires that groupNumber
 * - avoids timetable clashes
 * - schedules the most constrained classes first
 * - uses backtracking if an earlier choice causes a dead end
 *
 * Returns:
 * {
 *   standardEntries: [
 *     {
 *       course,
 *       offering,
 *       slotIds
 *     }
 *   ],
 *
 *   studentEntries: [
 *     {
 *       course,
 *       slots
 *     }
 *   ]
 * }
 */
async function buildTimetable(courses, major, semester, termId, key) {
  const rand = seededRandom(key);

  const offeringsByCourse = await getOfferingsForCourses(
    courses,
    termId
  );

  /*
   * Build the list of classes required by the courses.
   *
   * 2 contact hours = 1 timetable slot.
   */
  const classes = [];

  for (const course of courses) {
    for (const type of ['lecture', 'tutorial', 'lab']) {
      const count = Math.floor(
        (course[`${type}Hours`] || 0) / 2
      );

      for (let i = 0; i < count; i++) {
        classes.push({
          course,
          type,
        });
      }
    }
  }

  if (!classes.length) {
    throw new Error(
      `No timetable classes could be generated for ${major} semester ${semester}`
    );
  }

  /*
   * IMPORTANT:
   *
   * Do not remove days before solving the timetable.
   *
   * Forcing 1-2 days off can make a perfectly valid timetable
   * impossible.
   *
   * We use all available days while solving and calculate the
   * actual days off after the timetable is complete.
   */
  const offDays = [];

  const teachingDays = shuffle([...DAYS], rand);

  /*
   * Determine the preferred group number.
   *
   * A -> 1
   * B -> 2
   * C -> 3
   */
  const groupLetter = key.split('-').at(-1);

  const preferredGroupNumber =
    GROUP_LETTERS.indexOf(groupLetter) + 1;

  /*
   * StandardGroup entries.
   *
   * One course has one Offering.
   */
  const standardEntries = new Map();

  /*
   * StudentSchedule entries.
   */
  const studentEntries = new Map();

  for (const course of courses) {
    const offering = offeringsByCourse.get(
      String(course._id)
    );

    /*
     * This should never happen because getOfferingsForCourses()
     * already checks for missing offerings, but keep the explicit
     * check here so we never create an entry without `offering`.
     */
    if (!offering) {
      throw new Error(
        `Offering missing for course ${course.code} in ${TERM_NAME}`
      );
    }

    standardEntries.set(String(course._id), {
      course: course._id,
      offering: offering._id,
      slotIds: [],
    });

    studentEntries.set(String(course._id), {
      course: course._id,
      slots: [],
    });
  }

  /**
   * Returns all valid candidates for a class.
   *
   * The preferred group is put first, but other group numbers
   * are still allowed.
   */
  function getCandidates(course, type) {
    const offering = offeringsByCourse.get(
      String(course._id)
    );

    if (!offering) {
      return [];
    }

    const candidates = offering.slots.filter((slot) => {
      if (slot.type !== type) {
        return false;
      }

      if (!teachingDays.includes(slot.day)) {
        return false;
      }

      return true;
    });

    /*
     * Shuffle first so that equally suitable slots don't always
     * produce identical schedules.
     */
    const shuffled = shuffle(candidates, rand);

    /*
     * Preferred group slots come first.
     *
     * IMPORTANT:
     * This does NOT remove slots belonging to other groups.
     */
    return shuffled.sort((a, b) => {
      const aPreferred =
        a.groupNumber === preferredGroupNumber;

      const bPreferred =
        b.groupNumber === preferredGroupNumber;

      if (aPreferred && !bPreferred) {
        return -1;
      }

      if (!aPreferred && bPreferred) {
        return 1;
      }

      return 0;
    });
  }

  /*
   * Schedule the most constrained classes first.
   *
   * Example:
   *
   * PHYS tutorial -> 3 possible slots
   * MATH lecture  -> 8 possible slots
   *
   * PHYS gets scheduled first.
   *
   * This greatly improves the chance of finding a valid
   * timetable.
   */
  const shuffledClasses = shuffle(classes, rand).sort(
    (a, b) => {
      const aCandidates = getCandidates(
        a.course,
        a.type
      );

      const bCandidates = getCandidates(
        b.course,
        b.type
      );

      return (
        aCandidates.length -
        bCandidates.length
      );
    }
  );

  /*
   * Stores the selected timetable positions.
   */
  const selectedPositions = [];

  /*
   * Stores the complete assignment for each class.
   */
  const selectedAssignments = [];

  /**
   * Returns true if the slot clashes with anything already
   * selected.
   */
  function hasClash(slot) {
    return selectedPositions.some((selected) =>
      clashes(selected, slot)
    );
  }

  /**
   * Backtracking timetable builder.
   */
  function assignClass(index) {
    /*
     * All classes successfully assigned.
     */
    if (index >= shuffledClasses.length) {
      return true;
    }

    const { course, type } =
      shuffledClasses[index];

    const candidates = getCandidates(
      course,
      type
    );

    /*
     * Only try slots that don't clash.
     */
    const available = candidates.filter(
      (slot) => !hasClash(slot)
    );

    /*
     * Try every possible slot.
     *
     * If a later class cannot be scheduled, we undo the
     * current choice and try another slot.
     */
    for (const chosen of available) {
      /*
       * Temporarily select this slot.
       */
      selectedPositions.push(chosen);

      selectedAssignments.push({
        course,
        type,
        slot: chosen,
      });

      /*
       * Try to schedule the next class.
       */
      if (assignClass(index + 1)) {
        return true;
      }

      /*
       * Dead end.
       *
       * Remove this choice and try the next candidate.
       */
      selectedPositions.pop();
      selectedAssignments.pop();
    }

    /*
     * No valid slot exists for this class given the current
     * assignments.
     */
    return false;
  }

  const success = assignClass(0);

  if (!success) {
    /*
     * Produce a useful diagnostic instead of silently creating
     * a conflicting timetable.
     */
    const classDescription = shuffledClasses
      .map(
        ({ course, type }) =>
          `${course.code} ${type}`
      )
      .join(', ');

    throw new Error(
      `Could not build a clash-free timetable for ` +
        `${major} semester ${semester}. ` +
        `Classes: ${classDescription}`
    );
  }

  /*
   * Convert the successful assignments into the required
   * StandardGroup and StudentSchedule structures.
   */
  for (const assignment of selectedAssignments) {
    const {
      course,
      slot,
    } = assignment;

    const standardEntry =
      standardEntries.get(
        String(course._id)
      );

    const studentEntry =
      studentEntries.get(
        String(course._id)
      );

    if (!standardEntry) {
      throw new Error(
        `StandardGroup entry missing for ${course.code}`
      );
    }

    if (!studentEntry) {
      throw new Error(
        `StudentSchedule entry missing for ${course.code}`
      );
    }

    /*
     * IMPORTANT:
     *
     * The StandardGroup schema requires `offering`.
     *
     * It is assigned when the entry is created above.
     * Here we only add the selected slot ID.
     */
    standardEntry.slotIds.push(slot._id);

    studentEntry.slots.push(
      studentSlotFromOffering(slot)
    );
  }

  return {
    standardEntries: [
      ...standardEntries.values(),
    ],

    studentEntries: [
      ...studentEntries.values(),
    ],

    offDays,
  };
}

/**
 * Days with no classes.
 */
function daysOffOf(entries) {
  const used = new Set(
    entries.flatMap((entry) =>
      entry.slots.map((slot) => slot.day)
    )
  );

  return DAYS.filter(
    (day) => !used.has(day)
  );
}

/**
 * Courses recommended for a major + semester.
 */
function semesterCourses(
  major,
  semester
) {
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
 * Seeds StandardGroups and normal students.
 */
async function seedStandardGroups(termId) {
  console.log(
    'Seeding standard groups and normal student schedules...'
  );

  const students = await User.find({
    role: 'student',
    studentType: 'normal',
  }).sort({ studentId: 1 });

  const combos = [
    ...new Map(
      students.map((student) => [
        `${student.major}-${student.currentSemester}`,
        student,
      ])
    ).values(),
  ].map((student) => ({
    major: student.major,
    semester: student.currentSemester,
  }));

  for (const {
    major,
    semester,
  } of combos) {
    const courses = await semesterCourses(
      major,
      semester
    );

    if (!courses.length) {
      throw new Error(
        `No courses found for ${major} semester ${semester}`
      );
    }

    const groups = [];

    /*
     * Create A, B and C groups.
     */
    for (const letter of GROUP_LETTERS) {
      const studyGroup = `${semester}-${letter}`;

      const timetable =
        await buildTimetable(
          courses,
          major,
          semester,
          termId,
          `${TERM_NAME}-${major}-${studyGroup}`
        );

      /*
       * Safety check before inserting.
       *
       * Every StandardGroup entry must have an offering.
       */
      for (
        const entry of timetable.standardEntries
      ) {
        if (!entry.offering) {
          throw new Error(
            `Missing offering for course ${entry.course} ` +
              `in StandardGroup ${studyGroup}`
          );
        }
      }

      const group =
        await StandardGroup.create({
          term: termId,
          major,
          semester,
          studyGroup,
          entries:
            timetable.standardEntries,
          status: 'published',
        });

      groups.push({
        document: group,
        studentEntries:
          timetable.studentEntries,
      });

      console.log(
        `Group: ${major} ${studyGroup} | ` +
          `Courses: ${courses.length} | ` +
          `Days off: ${daysOffOf(
            timetable.studentEntries
          ).join(', ') || 'None'}`
      );
    }

    /*
     * Give each normal student the timetable of
     * their group.
     */
    for (
      const student of students.filter(
        (s) =>
          s.major === major &&
          s.currentSemester === semester
      )
    ) {
      const group =
        groups.find(
          (g) =>
            g.document.studyGroup ===
            student.studyGroup
        ) || groups[0];

      await StudentSchedule.create({
        student: student._id,
        studentType: 'normal',
        term: TERM_NAME,
        status: 'processed',
        group: group.document._id,
        entries: group.studentEntries,
      });

      console.log(
        `Student: ${student.fullName} | ` +
          `Group: ${major} ${group.document.studyGroup} | ` +
          `Status: processed`
      );
    }
  }
}

/**
 * Seeds advising students' schedules.
 */
async function seedAdvisingSchedules(termId) {
  console.log(
    'Seeding advising schedules...'
  );

  const advisingStudentsData = [
    {
      id: '64-10001',
      status: 'processed',
    },
    {
      id: '64-10005',
      status: 'processed',
    },
    {
      id: '64-10007',
      status: 'processed',
    },
    {
      id: '64-10009',
      status: 'processed',
    },

    {
      id: '64-10002',
      status: 'ready_for_review',
    },
    {
      id: '64-10004',
      status: 'ready_for_review',
    },
    {
      id: '64-10008',
      status: 'ready_for_review',
    },

    {
      id: '64-10003',
      status: 'draft',
    },
    {
      id: '64-10006',
      status: 'draft',
    },
    {
      id: '64-10010',
      status: 'draft',
    },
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

    const isDraft =
      data.status === 'draft';

    const numCourses = isDraft ? 3 : 5;

    let courseCodes = [];

    /*
     * 1. Current semester courses.
     */
    const currentSemCourses =
      await Course.find({
        majors: {
          $elemMatch: {
            recommendedSemester:
              user.currentSemester,
            major: user.major,
          },
        },
      });

    courseCodes =
      currentSemCourses
        .map((course) => course.code)
        .slice(0, numCourses - 1);

    /*
     * 2. Add other courses if needed.
     */
    if (
      courseCodes.length <
      numCourses - 1
    ) {
      const otherCourses =
        await Course.find({
          majors: {
            $elemMatch: {
              major: user.major,
            },
          },
        }).limit(
          numCourses -
            1 -
            courseCodes.length
        );

      courseCodes.push(
        ...otherCourses.map(
          (course) => course.code
        )
      );
    }

    /*
     * 3. Add one retake from a previous semester.
     */
    const prevCourses =
      await Course.find({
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
      courseCodes.push(
        prevCourses[0].code
      );
    }

    /*
     * Remove duplicates.
     */
    courseCodes = [
      ...new Set(courseCodes),
    ];

    const courses = [];

    for (const code of courseCodes) {
      const course =
        await Course.findOne({ code });

      if (!course) {
        throw new Error(
          `Course not found for code: ${code}`
        );
      }

      courses.push(course);
    }

    /*
     * Use actual offerings for the advising
     * timetable too.
     */
    const timetable =
      await buildTimetable(
        courses,
        user.major,
        user.currentSemester,
        termId,
        `${TERM_NAME}-${data.id}`
      );

    const entries =
      timetable.studentEntries;

    /*
     * Draft schedules intentionally have
     * one missing slot.
     */
    if (isDraft) {
      const perDay = {};

      entries.forEach((entry) => {
        entry.slots.forEach((slot) => {
          perDay[slot.day] =
            (perDay[slot.day] || 0) + 1;
        });
      });

      const all =
        entries.flatMap((entry) =>
          entry.slots.map(
            (slot, index) => ({
              entry,
              slot,
              index,
            })
          )
        );

      const removable = ({ slot }) =>
        perDay[slot.day] > 1;

      const pick =
        all.find(
          (item) =>
            item.slot.type === 'lab' &&
            removable(item)
        ) ||
        all.find(removable);

      if (pick) {
        pick.entry.slots.splice(
          pick.index,
          1
        );
      }
    }

    await StudentSchedule.create({
      student: user._id,
      studentType: 'advising',
      term: TERM_NAME,
      status: data.status,
      entries,
    });

    const totalSlots =
      entries.reduce(
        (sum, entry) =>
          sum + entry.slots.length,
        0
      );

    console.log(
      `Student: ${user.fullName} | ` +
        `Status: ${data.status} | ` +
        `Courses: ${entries.length} | ` +
        `Slots: ${totalSlots} | ` +
        `Days off: ${daysOffOf(
          entries
        ).join(', ') || 'None'}`
    );
  }

  console.log(
    'Advising schedules seeded successfully.'
  );
}

/**
 * Main seed function.
 */
async function seed() {
  try {
    await mongoose.connect(
      process.env.MONGO_URI
    );

    /*
     * Find the actual Term document.
     *
     * Your Term model stores:
     * academicYear = "2026-2027"
     * season = "Winter"
     */
    const term = await Term.findOne({
      academicYear: '2026-2027',
      season: 'Winter',
    });

    if (!term) {
      throw new Error(
        'Term not found: Winter 2026-2027'
      );
    }

    console.log(
      `Using term: Winter ${term.academicYear} (${term._id})`
    );

    /*
     * Re-runnable:
     * clear this term's schedules.
     */
    await StudentSchedule.deleteMany({
      term: TERM_NAME,
    });

    /*
     * Delete the StandardGroups created by this seed.
     *
     * IMPORTANT:
     * StandardGroup.term is an ObjectId, so use term._id,
     * not the string TERM_NAME.
     */
    await StandardGroup.deleteMany({
      term: term._id,
    });

    await seedStandardGroups(
      term._id
    );

    await seedAdvisingSchedules(
      term._id
    );

    console.log(
      '\nSchedules seeding complete.'
    );
  } catch (err) {
    console.error(
      '\nSchedule seed failed:'
    );
    console.error(err);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seed();
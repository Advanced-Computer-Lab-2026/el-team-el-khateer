// Run with: npm run seed:courses   (from /backend). M6 owns this file.
// Loads every CS and DMET course from the "MET and DMET Curriculum" sheet plus 10 electives.
// Safe to re-run: courses are matched by code and updated in place (never wiped), so the
// _ids that offerings and schedules point at stay the same.
require('dotenv').config();
const mongoose = require('mongoose');
const Course = require('../models/Course');

// Which majors take the course, and in which semester.
const both = (sem) => ({ CS: sem, DMET: sem });
const cs = (sem) => ({ CS: sem });
const dmet = (sem) => ({ DMET: sem });

// [code, name, lecture hours, tutorial hours, lab hours, credit hours, type, semesters, prerequisites]
// Credit hours = the sheet's "Total Hours". The sheet does not list offering seasons, so they
// are derived below: odd semesters run in Winter, even semesters in Spring.
const courses = [
  // ---- Semester 1 ----
  ['CSEN 102', 'Introduction to Computer Science', 2, 2, 2, 6, 'core', both(1), []],
  ['MATH 103', 'Maths', 4, 4, 0, 8, 'core', both(1), []],
  ['CHEMP 102', 'Chemistry (p)', 0, 0, 2, 2, 'core', both(1), []],
  ['CHEMT 102', 'Chemistry (t)', 2, 2, 0, 4, 'core', both(1), []],
  ['PHYS 101', 'Physics', 3, 2, 0, 5, 'core', both(1), []],
  ['EDPT 201', 'Production Technology', 1, 2, 0, 3, 'core', both(1), []],

  // ---- Semester 2 ----
  ['MATH 203', 'Mathematics I', 4, 4, 0, 8, 'core', both(2), ['MATH 103']],
  ['PHYS 202', 'Physics II', 3, 2, 0, 5, 'core', both(2), ['PHYS 101']],
  ['CSEN 202', 'Introduction to Computer Programming', 2, 2, 2, 6, 'core', both(2), ['CSEN 102']],
  ['ENGD 301', 'Engineering Drawing & Design', 1, 2, 0, 3, 'core', both(2), []],
  ['ELCT 201', 'Digital Logic Design', 2, 2, 0, 4, 'core', both(2), []],

  // ---- Semester 3 ----
  ['MATH 301', 'Mathematics III', 4, 4, 0, 8, 'core', both(3), ['MATH 103', 'MATH 203']],
  ['PHYSP 301', 'Physics III (p)', 0, 0, 2, 2, 'core', both(3), []],
  ['PHYST 301', 'Physics III (t)', 3, 2, 0, 5, 'core', both(3), ['PHYS 101', 'PHYS 202']],
  ['ELCT 301', 'Electric Circuits I', 2, 2, 2, 6, 'core', both(3), []],
  ['CSEN 301', 'Data Structures and Algorithms', 2, 2, 2, 6, 'core', both(3), ['CSEN 102', 'CSEN 202']],

  // ---- Semester 4 ----
  ['MATH 401', 'Mathematics IV Probability and Statistics', 2, 2, 0, 4, 'core', both(4), ['MATH 103', 'MATH 203', 'MATH 301']],
  ['CSEN 403', 'Concepts of Programming Languages', 2, 2, 0, 4, 'core', both(4), ['CSEN 202']],
  ['CSIS 402', 'Computer Organization and System Programming', 2, 2, 0, 4, 'core', both(4), ['ELCT 201']],
  ['CSEN 401', 'Computer Programming Lab', 2, 0, 2, 4, 'core', both(4), ['CSEN 202', 'CSEN 301']],
  ['ELCT 401', 'Electric Circuits II', 2, 2, 2, 6, 'core', both(4), ['ELCT 301']],
  ['COMM 401', 'Signal and System Theory', 2, 2, 2, 6, 'core', both(4), ['MATH 103']],

  // ---- Semester 5 ----
  ['MATH 501', 'Mathematics V (Discrete Math)', 2, 2, 0, 4, 'core', both(5), []],
  ['DMET 501', 'Introduction to Media Engineering', 2, 2, 0, 4, 'core', both(5), ['CSEN 202']],
  ['CSEN 501', 'Data Base I', 2, 2, 2, 6, 'core', both(5), []],
  ['CSEN 503', 'Introduction to Communication Networks', 2, 2, 0, 4, 'core', both(5), ['CSEN 301']],
  ['CSEN 605', 'Digital System Design', 2, 2, 0, 4, 'core', both(5), []],
  ['CSEN 502', 'Theory of Computation', 4, 2, 0, 6, 'core', cs(5), ['CSEN 202']],
  // Semester 5 for DMET, semester 7 for CS. (The sheet's semester-5 row has total hours 0 - a typo; 6 is used.)
  ['DMET 502', 'Computer Graphics', 2, 2, 2, 6, 'core', { DMET: 5, CS: 7 }, ['CSEN 202', 'CSEN 301']],

  // ---- Semester 6 ----
  ['CSEN 601', 'Computer System Architecture', 2, 2, 2, 6, 'core', both(6), ['ELCT 201', 'CSIS 402']],
  ['CSEN 602', 'Operating Systems', 2, 2, 0, 4, 'core', both(6), ['CSEN 301']],
  ['MNGT 601', 'Introduction to Management', 2, 0, 0, 2, 'huma', both(6), []],
  ['DMET 602', 'Network and Media lab', 2, 0, 2, 4, 'core', both(6), ['CSEN 503']],
  ['CSEN 603', 'Software Engineering', 2, 0, 2, 4, 'core', cs(6), []],
  ['CSEN 604', 'Data Bases II', 2, 0, 2, 4, 'core', cs(6), ['CSEN 501']],
  ['DMET 601', 'Web Technologies and Usability', 2, 0, 2, 4, 'core', dmet(6), ['CSEN 202']],
  ['DMET 603', 'Digital Signal Processing', 2, 2, 0, 4, 'core', dmet(6), ['COMM 401']],

  // ---- Semester 7 ----
  ['CSEN 701', 'Embedded System Architecture', 3, 2, 0, 5, 'core', both(7), []],
  ['CSEN 703', 'Analysis and Design of Algorithms', 2, 2, 0, 4, 'core', cs(7), []],
  ['CSEN 702', 'Microprocessors', 3, 2, 0, 5, 'core', cs(7), ['CSEN 601']],
  ['CSEN 704', 'Advanced Computer Lab', 0, 0, 4, 4, 'core', cs(7), []],
  ['DMET 702', 'Visualization and Animation', 3, 2, 2, 7, 'core', dmet(7), ['CSEN 202', 'CSEN 301', 'DMET 502']],
  ['DMET 703', 'Video and Audio Technology', 2, 2, 0, 4, 'core', dmet(7), ['DMET 603']],
  ['DMET 704', 'Multimedia & Networking', 2, 2, 0, 4, 'core', dmet(7), ['CSEN 503']],
  ['DMET 706', 'Advanced Media Lab', 0, 0, 4, 4, 'core', dmet(7), []],

  // (Semester 8 is the bachelor project - the sheet lists no courses for it.)

  // ---- Semester 9 ----
  ['DMET 901', 'Computer Vision', 2, 2, 0, 4, 'core', both(9), ['DMET 502']],
  ['CSEN 901', 'Artificial Intelligence', 2, 2, 0, 4, 'core', cs(9), ['CSEN 301']],
  ['CSEN 903', 'Advanced Computer Lab', 0, 0, 4, 4, 'core', cs(9), []],
  ['DMET 902', 'Advanced Video Processing', 2, 2, 0, 4, 'core', dmet(9), ['DMET 603', 'DMET 703']],
  ['DMET 904', 'Advanced Media Lab', 0, 0, 4, 4, 'core', dmet(9), []],

  // ---- Semester 10 ----
  ['HUMA 1001', 'Project Management', 2, 2, 0, 4, 'huma', both(10), []],
  ['CSEN 1004', 'Seminar', 2, 0, 0, 2, 'core', both(10), []], // the sheet gives no code ("xxxx")
  ['CSEN 1001', 'Computer and Network Security', 2, 2, 0, 4, 'core', cs(10), []],
  ['CSEN 1002', 'Advanced Computer Lab', 0, 0, 4, 4, 'core', cs(10), []],
  ['CSEN 1003', 'Compiler', 2, 2, 0, 4, 'core', cs(10), ['CSEN 502']],
  ['DMET 1001', 'Image Processing', 2, 2, 0, 4, 'core', dmet(10), ['DMET 603']],
  ['DMET 1002', 'Advanced Media Lab', 0, 0, 4, 4, 'core', dmet(10), []],
  ['DMET 1003', 'Audio and Acoustics', 2, 2, 0, 4, 'core', dmet(10), ['DMET 603', 'COMM 401']],

  // ---- English courses (semesters 1-4, 2 hours each) ----
  ['AS 102', 'English for Academic Purposes', 0, 2, 0, 2, 'huma', both(1), []],
  ['SM 101', 'Scientific Methods', 0, 2, 0, 2, 'huma', both(2), []],
  ['RPW 401', 'Research Paper Writing', 0, 2, 0, 2, 'huma', both(3), []],
  ['CPS 402', 'Communication and Presentation Skills', 0, 2, 0, 2, 'huma', both(4), []],

  // ---- German courses (semesters 1-4, 4 hours each) ----
  ['DE 101', 'German 1', 0, 4, 0, 4, 'huma', both(1), []],
  ['DE 202', 'German 2', 0, 4, 0, 4, 'huma', both(2), []],
  ['DE 303', 'German 3', 0, 4, 0, 4, 'huma', both(3), []],
  ['DE 404', 'German 4', 0, 4, 0, 4, 'huma', both(4), []],

  // ---- 10 electives (Elective I / II slots of semesters 9 and 10: 2 lecture + 2 tutorial hours) ----
  // The sheet only has "xxxx" placeholders, so these codes are assigned by the team.
  ['CSEN 911', 'Machine Learning', 2, 2, 0, 4, 'elective', both(9), ['MATH 401']],
  ['CSEN 912', 'Human-Computer Interaction', 2, 2, 0, 4, 'elective', both(9), []],
  ['CSEN 913', 'Knowledge Representation and Reasoning', 2, 2, 0, 4, 'elective', both(9), []],
  ['CSEN 914', 'Information Retrieval', 2, 2, 0, 4, 'elective', both(9), []],
  ['DMET 911', 'Computer Game Development', 2, 2, 0, 4, 'elective', both(9), []],
  ['CSEN 1011', 'Deep Learning', 2, 2, 0, 4, 'elective', both(10), ['CSEN 911']],
  ['CSEN 1012', 'Cloud Computing', 2, 2, 0, 4, 'elective', both(10), []],
  ['CSEN 1013', 'Data Engineering', 2, 2, 0, 4, 'elective', both(10), []],
  ['CSEN 1014', 'Natural Language Processing', 2, 2, 0, 4, 'elective', both(10), []],
  ['DMET 1011', 'Mobile Application Development', 2, 2, 0, 4, 'elective', both(10), []],
];

const seasonOf = (semester) => (semester % 2 === 1 ? 'Winter' : 'Spring');

async function seedCourses() {
  await mongoose.connect(process.env.MONGO_URI);

  // Pass 1: create or update every course without prerequisites, so all of them exist.
  const idByCode = {};
  for (const [code, name, lectureHours, tutorialHours, labHours, creditHours, type, semesters] of courses) {
    const majors = Object.entries(semesters).map(([major, recommendedSemester]) => ({ major, recommendedSemester }));
    const offeringSeasons = [...new Set(majors.map((m) => seasonOf(m.recommendedSemester)))];

    const course = (await Course.findOne({ code })) || new Course({ code });
    course.set({ name, lectureHours, tutorialHours, labHours, creditHours, type, faculty: 'MET', majors, offeringSeasons });
    await course.save();
    idByCode[code] = course._id;
  }

  // Pass 2: link prerequisites by code.
  for (const row of courses) {
    const [code, prerequisites] = [row[0], row[8]];
    const missing = prerequisites.filter((p) => !idByCode[p]);
    if (missing.length) throw new Error(`${code}: unknown prerequisite ${missing.join(', ')}`);
    await Course.updateOne({ code }, { prerequisites: prerequisites.map((p) => idByCode[p]) });
  }

  const count = (type) => courses.filter((c) => c[6] === type).length;
  console.log(
    `Seeded ${courses.length} courses: ${count('core')} core, ${count('huma')} huma, ${count('elective')} electives.`
  );
  await mongoose.disconnect();
}

seedCourses().catch((err) => {
  console.error(err);
  process.exit(1);
});

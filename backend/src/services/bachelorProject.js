// Bachelor-project course rules (req 60). Owner: M4. Other members call this; nobody re-implements it.
// With the project a student may take up to four courses: at most two core and two humanities.
// Humanities taken with the project count as extra hours (they go through the extra-hours flow).

const PROJECT_TERMS = ['Winter', 'Spring'];
const MAX_PROJECT_COURSES = 4;
const MAX_CORE = 2;
const MAX_HUMANITIES = 2;

// Humanities allowed with the project: German courses, Seminar, Introduction to Management and
// Project Management. Matched by name, as the requirement words them (English courses are not included).
const HUMANITIES_NAME = /^german\b|\bseminar\b|^introduction to management$|^project management$/i;

function isProjectTerm(term) {
  return PROJECT_TERMS.includes(term);
}

function isBachelorHumanity(course) {
  return course.type === 'huma' && HUMANITIES_NAME.test(String(course.name || '').trim());
}

// 'core' | 'humanity' | null (electives and other humanities cannot be taken with the project)
function classifyProjectCourse(course) {
  if (course.type === 'core') return 'core';
  if (isBachelorHumanity(course)) return 'humanity';
  return null;
}

// Humanities taken with the project are flagged extraHours: true on the schedule.
function needsExtraHours(course) {
  return isBachelorHumanity(course);
}

// courses: the courses taken with the project [{ code, name, type }]
function checkProjectCourses(courses) {
  const errors = [];
  let core = 0;
  let humanities = 0;

  for (const course of courses) {
    const kind = classifyProjectCourse(course);
    if (kind === 'core') core += 1;
    else if (kind === 'humanity') humanities += 1;
    else errors.push(`${course.code} cannot be taken with the bachelor project`);
  }

  if (courses.length > MAX_PROJECT_COURSES) {
    errors.push(`At most ${MAX_PROJECT_COURSES} courses can be taken with the bachelor project`);
  }
  if (core > MAX_CORE) errors.push(`At most ${MAX_CORE} core courses can be taken with the bachelor project`);
  if (humanities > MAX_HUMANITIES) {
    errors.push(`At most ${MAX_HUMANITIES} humanities courses can be taken with the bachelor project`);
  }

  return { valid: errors.length === 0, core, humanities, total: courses.length, errors };
}

module.exports = {
  PROJECT_TERMS, MAX_PROJECT_COURSES, MAX_CORE, MAX_HUMANITIES,
  isProjectTerm, isBachelorHumanity, classifyProjectCourse, needsExtraHours, checkProjectCourses,
};
// Owner: M6 - requirements 18, 20. The catalogue rules that need a database lookup:
// unique course code, positive credit hours, and prerequisites that really exist.
// (Simple field rules - required fields, allowed types, etc. - live in models/Course.js.)
//
// It collects every problem and never throws, so it can check one course from a form or
// each row of an import:
//
//   const { validateCourse } = require('../services/courseValidator');
//   const { errors, prerequisites } = await validateCourse(data, existingCourseId);
//   if (errors.length) ...            // list of messages for the user
//   data.prerequisites = prerequisites; // prerequisite _ids, ready to save
const mongoose = require('mongoose');
const Course = require('../models/Course');

// Same form the model stores: uppercase with single spaces, e.g. " csen  301" -> "CSEN 301".
const normalizeCode = (code) => String(code).trim().replace(/\s+/g, ' ').toUpperCase();

// True when one of the courses in `start` requires `courseId`, directly or through other courses.
async function leadsBackTo(start, courseId) {
  const seen = new Set();
  let toVisit = start;
  while (toVisit.length) {
    const nextIds = [];
    toVisit.forEach((c) => {
      seen.add(String(c._id));
      c.prerequisites.forEach((p) => {
        if (!seen.has(String(p))) nextIds.push(p);
      });
    });
    if (nextIds.some((id) => String(id) === String(courseId))) return true;
    toVisit = await Course.find({ _id: { $in: nextIds } }).select('prerequisites');
  }
  return false;
}

// Each prerequisite may be given as a course _id or a course code ("CSEN 301").
async function checkPrerequisites(prerequisites, courseId, errors) {
  if (!Array.isArray(prerequisites)) {
    errors.push('Prerequisites must be a list of courses');
    return undefined;
  }

  const found = [];
  const missing = [];
  for (const value of [...new Set(prerequisites.map(String))]) {
    const course = mongoose.isValidObjectId(value)
      ? await Course.findById(value).select('code prerequisites')
      : await Course.findOne({ code: normalizeCode(value) }).select('code prerequisites');
    if (course) found.push(course);
    else missing.push(value);
  }

  if (missing.length) {
    errors.push(`Prerequisite does not exist in the catalogue: ${missing.join(', ')}`);
    return undefined;
  }
  if (courseId && found.some((c) => String(c._id) === String(courseId))) {
    errors.push('A course cannot be its own prerequisite');
    return undefined;
  }
  if (courseId && (await leadsBackTo(found, courseId))) {
    errors.push('These prerequisites would create a loop (one of them already requires this course)');
    return undefined;
  }
  return [...new Set(found.map((c) => String(c._id)))];
}

// data: the fields being created or changed. Only the fields that are present are checked,
// so it works for a full create and for a partial update.
// courseId: the course being updated; leave it out when creating.
async function validateCourse(data, courseId) {
  const errors = [];
  let prerequisites;

  if (data.code !== undefined && data.code !== null && String(data.code).trim()) {
    const code = normalizeCode(data.code);
    const existing = await Course.findOne({ code }).select('_id');
    if (existing && String(existing._id) !== String(courseId)) {
      errors.push(`A course with code ${code} already exists`);
    }
  }

  if (data.creditHours !== undefined) {
    const hours = Number(data.creditHours);
    if (data.creditHours === null || data.creditHours === '' || !Number.isFinite(hours) || hours <= 0) {
      errors.push('Credit hours must be a positive number');
    }
  }

  if (data.prerequisites !== undefined) {
    prerequisites = await checkPrerequisites(data.prerequisites, courseId, errors);
  }

  return { errors, prerequisites };
}

module.exports = { validateCourse, normalizeCode };

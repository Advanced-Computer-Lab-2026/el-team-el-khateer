// Owner: M6 - requirements 18 (create), 19 (view), 20 (update), 21 (delete) for the course catalogue.
const mongoose = require('mongoose');
const Course = require('../models/Course');
const { HttpError } = require('../middleware/errorHandler');

const FIELDS = [
  'code', 'name', 'creditHours', 'lectureHours', 'tutorialHours', 'labHours',
  'type', 'faculty', 'majors', 'offeringSeasons', 'prerequisites',
];
const PREREQ_FIELDS = 'code name';

function pickFields(body) {
  const data = {};
  FIELDS.forEach((f) => {
    if (body[f] !== undefined) data[f] = body[f];
  });
  return data;
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Prerequisites must be existing courses, never the course itself, and never a course
// that (directly or through other courses) already requires this one.
async function checkPrerequisites(prerequisites, courseId) {
  if (prerequisites === undefined) return;
  if (!Array.isArray(prerequisites)) throw new HttpError(400, 'Prerequisites must be a list of course ids');

  const ids = [...new Set(prerequisites.map(String))];
  if (ids.some((id) => !mongoose.isValidObjectId(id))) throw new HttpError(400, 'Invalid prerequisite');
  if (courseId && ids.includes(String(courseId))) {
    throw new HttpError(400, 'A course cannot be its own prerequisite');
  }

  const found = await Course.find({ _id: { $in: ids } }).select('code prerequisites');
  if (found.length !== ids.length) throw new HttpError(400, 'One or more prerequisites do not exist');

  if (courseId) {
    const seen = new Set();
    let toVisit = found;
    while (toVisit.length) {
      const nextIds = [];
      toVisit.forEach((c) => {
        seen.add(String(c._id));
        c.prerequisites.forEach((p) => {
          if (!seen.has(String(p))) nextIds.push(p);
        });
      });
      if (nextIds.some((id) => String(id) === String(courseId))) {
        throw new HttpError(400, 'These prerequisites would create a loop (one of them already requires this course)');
      }
      toVisit = await Course.find({ _id: { $in: nextIds } }).select('prerequisites');
    }
  }
}

async function assertCodeFree(code, ignoreId) {
  const existing = await Course.findOne({ code });
  if (existing && String(existing._id) !== String(ignoreId)) {
    throw new HttpError(409, `A course with code ${code} already exists`);
  }
}

// GET /api/courses?search=&type=&major=&semester=&season=   (any logged-in user)
exports.listCourses = async (req, res, next) => {
  try {
    const { search, type, major, semester, season } = req.query;
    const filter = {};

    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ code: rx }, { name: rx }];
    }
    if (type) filter.type = type;
    if (season) filter.offeringSeasons = season;
    if (major || semester) {
      const match = {};
      if (major) match.major = major;
      if (semester) {
        if (Number.isNaN(Number(semester))) throw new HttpError(400, 'Semester must be a number');
        match.recommendedSemester = Number(semester);
      }
      filter.majors = { $elemMatch: match };
    }

    const courses = await Course.find(filter).populate('prerequisites', PREREQ_FIELDS).sort({ code: 1 });
    res.json(courses);
  } catch (err) {
    next(err);
  }
};

// GET /api/courses/:id   (any logged-in user)
exports.getCourse = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id).populate('prerequisites', PREREQ_FIELDS);
    if (!course) throw new HttpError(404, 'Course not found');
    res.json(course);
  } catch (err) {
    next(err);
  }
};

// POST /api/courses   (administrator only)
exports.createCourse = async (req, res, next) => {
  try {
    const data = pickFields(req.body);
    await checkPrerequisites(data.prerequisites);

    const course = new Course(data);
    await course.validate();
    await assertCodeFree(course.code);
    await course.save();

    res.status(201).json(await course.populate('prerequisites', PREREQ_FIELDS));
  } catch (err) {
    next(err);
  }
};

// PUT /api/courses/:id   (administrator only)
exports.updateCourse = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) throw new HttpError(404, 'Course not found');

    const data = pickFields(req.body);
    await checkPrerequisites(data.prerequisites, course._id);

    course.set(data);
    await course.validate();
    await assertCodeFree(course.code, course._id);
    await course.save();

    res.json(await course.populate('prerequisites', PREREQ_FIELDS));
  } catch (err) {
    next(err);
  }
};

// DELETE /api/courses/:id   (administrator only)
exports.deleteCourse = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) throw new HttpError(404, 'Course not found');

    // Deleting would leave other courses pointing at a prerequisite that no longer exists.
    const dependants = await Course.find({ prerequisites: course._id }).select('code').sort({ code: 1 });
    if (dependants.length) {
      throw new HttpError(
        409,
        `${course.code} is a prerequisite of ${dependants.map((c) => c.code).join(', ')}. Remove it from those courses first.`
      );
    }

    await course.deleteOne();
    res.json({ message: `${course.code} deleted` });
  } catch (err) {
    next(err);
  }
};

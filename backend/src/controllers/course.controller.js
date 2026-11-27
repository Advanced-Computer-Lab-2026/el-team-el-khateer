// Owner: M6 - requirements 18 (create), 19 (view), 20 (update), 21 (delete) for the course catalogue.
const Course = require('../models/Course');
const { HttpError } = require('../middleware/errorHandler');
const { validateCourse } = require('../services/courseValidator');
const { findCourseUsage } = require('../services/offeringService');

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

// The database-backed rules (unique code, positive credit hours, existing prerequisites)
// are in services/courseValidator.js. Throws one 400 listing every problem it found.
async function runValidator(data, courseId) {
  const { errors, prerequisites } = await validateCourse(data, courseId);
  if (errors.length) throw new HttpError(400, errors.join(', '));
  if (prerequisites) data.prerequisites = prerequisites;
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
    await runValidator(data);

    const course = new Course(data);
    await course.validate();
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
    await runValidator(data, course._id);

    course.set(data);
    await course.validate();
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

    // Offerings, schedules and Standard Group templates would be left pointing at a course that no longer exists.
    const usedBy = await findCourseUsage(course._id);
    if (usedBy.length) {
      throw new HttpError(
        409,
        `${course.code} cannot be deleted because it is still used by ${usedBy.join('; ')}. Remove those first.`
      );
    }

    await course.deleteOne();
    res.json({ message: `${course.code} deleted` });
  } catch (err) {
    next(err);
  }
};

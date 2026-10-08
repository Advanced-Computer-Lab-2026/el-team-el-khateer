// Owner: M7 - requirements 22 (create) and 23 (view) for course offerings.
const mongoose = require('mongoose');
const Offering = require('../models/Offering');
const Course = require('../models/Course');
const Term = require('../models/Term');
const { HttpError } = require('../middleware/errorHandler');

const COURSE_FIELDS = 'code name creditHours type';
const TERM_FIELDS = 'academicYear season';
const SLOT_FIELDS = ['type', 'groupNumber', 'day', 'startTime', 'endTime', 'room', 'maxCapacity'];
const STATUSES = ['draft', 'published'];

const norm = (text) => String(text).trim().toLowerCase();

// Only the fields the admin is allowed to type. assignedCount and status are never taken from the body.
function pickSlot(slot) {
  if (!slot || typeof slot !== 'object') throw new HttpError(400, 'Each slot must be an object');
  const data = {};
  SLOT_FIELDS.forEach((f) => {
    if (slot[f] !== undefined) data[f] = slot[f];
  });
  return data;
}

function pickFields(body) {
  const data = {};
  ['course', 'term', 'eligibleGroups'].forEach((f) => {
    if (body[f] !== undefined) data[f] = body[f];
  });

  if (body.instructors !== undefined) {
    if (!Array.isArray(body.instructors)) throw new HttpError(400, 'Instructors must be a list of names');
    const names = body.instructors.map((n) => String(n).trim()).filter(Boolean);
    data.instructors = names.filter((n, i) => names.findIndex((m) => norm(m) === norm(n)) === i);
  }
  if (body.slots !== undefined) {
    if (!Array.isArray(body.slots)) throw new HttpError(400, 'Slots must be a list');
    data.slots = body.slots.map(pickSlot);
  }
  return data;
}

const populateOffering = (offering) =>
  offering.populate([
    { path: 'course', select: COURSE_FIELDS },
    { path: 'term', select: TERM_FIELDS },
  ]);

// Two slots clash when they are on the same day and their times overlap ("08:30" strings compare correctly).
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const label = (s) => `${s.type} group ${s.groupNumber}, ${s.day} ${s.startTime}-${s.endTime}`;

// Timetable rules: no room used twice at the same time, and an instructor cannot be in two offerings at once.
async function checkConflicts(offering) {
  const mine = offering.slots;

  // 1. Inside this offering: same room, overlapping times.
  for (let i = 0; i < mine.length; i += 1) {
    for (let j = i + 1; j < mine.length; j += 1) {
      if (norm(mine[i].room) === norm(mine[j].room) && overlaps(mine[i], mine[j])) {
        throw new HttpError(409, `Room ${mine[i].room} is used twice at the same time (${label(mine[i])} and ${label(mine[j])})`);
      }
    }
  }

  // 2. Against the other offerings of the same term.
  const others = await Offering.find({ term: offering.term, _id: { $ne: offering._id } }).populate('course', 'code');
  const myInstructors = (offering.instructors || []).map(norm);

  for (const other of others) {
    const code = other.course ? other.course.code : 'another course';
    const sharedInstructor = (other.instructors || []).some((n) => myInstructors.includes(norm(n)));

    for (const a of mine) {
      for (const b of other.slots) {
        if (!overlaps(a, b)) continue;
        if (norm(a.room) === norm(b.room)) {
          throw new HttpError(409, `Room ${a.room} is already used by ${code} (${label(b)})`);
        }
        if (sharedInstructor) {
          throw new HttpError(409, `An instructor of this offering already teaches ${code} at that time (${label(b)})`);
        }
      }
    }
  }
}

// GET /api/offerings?term=&course=&status=   (administrator only)
exports.listOfferings = async (req, res, next) => {
  try {
    const { term, course, status } = req.query;
    const filter = {};

    if (term) {
      if (!mongoose.isValidObjectId(term)) throw new HttpError(400, 'Invalid term');
      filter.term = term;
    }
    if (course) {
      if (!mongoose.isValidObjectId(course)) throw new HttpError(400, 'Invalid course');
      filter.course = course;
    }
    if (status) {
      if (!STATUSES.includes(status)) throw new HttpError(400, 'Status must be draft or published');
      filter.status = status;
    }

    const offerings = await Offering.find(filter)
      .populate('course', COURSE_FIELDS)
      .populate('term', TERM_FIELDS);

    offerings.sort((a, b) => (a.course ? a.course.code : '').localeCompare(b.course ? b.course.code : ''));
    res.json(offerings);
  } catch (err) {
    next(err);
  }
};

// GET /api/offerings/:id   (administrator only) - one offering with all of its slots
exports.getOffering = async (req, res, next) => {
  try {
    const offering = await Offering.findById(req.params.id)
      .populate('course', COURSE_FIELDS)
      .populate('term', TERM_FIELDS);
    if (!offering) throw new HttpError(404, 'Offering not found');
    res.json(offering);
  } catch (err) {
    next(err);
  }
};

// POST /api/offerings   (administrator only)
exports.createOffering = async (req, res, next) => {
  try {
    const data = pickFields(req.body);

    if (!mongoose.isValidObjectId(data.course)) throw new HttpError(400, 'Select a valid course');
    if (!mongoose.isValidObjectId(data.term)) throw new HttpError(400, 'Select a valid term');

    const [course, term] = await Promise.all([Course.findById(data.course), Term.findById(data.term)]);
    if (!course) throw new HttpError(404, 'Course not found');
    if (!term) throw new HttpError(404, 'Term not found');

    if (await Offering.findOne({ course: course._id, term: term._id })) {
      throw new HttpError(409, `${course.code} already has an offering in ${term.season} ${term.academicYear}`);
    }
    if (!data.slots || data.slots.length === 0) {
      throw new HttpError(400, 'Add at least one lecture, tutorial or lab slot');
    }

    const offering = new Offering(data); // status starts as draft; publishing is a separate action (req 27)
    await offering.validate();
    await checkConflicts(offering);
    await offering.save();

    res.status(201).json(await populateOffering(offering));
  } catch (err) {
    next(err);
  }
};
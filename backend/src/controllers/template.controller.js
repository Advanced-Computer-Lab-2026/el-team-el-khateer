const mongoose = require('mongoose');
const StandardGroup = require('../models/StandardGroup');
const Offering = require('../models/Offering');
const Term = require('../models/Term'); // CHECK: file name in backend/src/models
const StudentSchedule = require('../models/StudentSchedule');
const { HttpError } = require('../middleware/errorHandler');

const MAJORS = ['CS', 'DMET'];

function checkIdentity({ term, major, semester, studyGroup }) {
  if (!mongoose.isValidObjectId(term)) throw new HttpError(400, 'A valid term is required');
  if (!MAJORS.includes(major)) throw new HttpError(400, 'Major must be CS or DMET');
  if (!Number.isInteger(semester) || semester < 1 || semester > 10) {
    throw new HttpError(400, 'Semester must be a whole number from 1 to 10');
  }
  if (typeof studyGroup !== 'string' || !studyGroup.trim()) {
    throw new HttpError(400, 'Study group is required');
  }
}

// Turns [{ offering, slotIds }] from the request into validated template entries.
async function buildEntries(term, major, semester, rawEntries) {
  if (!Array.isArray(rawEntries)) throw new HttpError(400, 'entries must be a list');

  const offeringIds = rawEntries.map((e) => e && e.offering);
  if (offeringIds.some((id) => !mongoose.isValidObjectId(id))) {
    throw new HttpError(400, 'Each entry needs a valid offering id');
  }
  if (new Set(offeringIds.map(String)).size !== offeringIds.length) {
    throw new HttpError(400, 'The same offering is listed twice');
  }

  const offerings = await Offering.find({ _id: { $in: offeringIds } }).populate('course', 'code name');
  const byId = new Map(offerings.map((o) => [String(o._id), o]));

  const built = [];
  const placed = []; // slots already in the template, used to detect time clashes

  for (const raw of rawEntries) {
    const offering = byId.get(String(raw.offering));
    if (!offering) throw new HttpError(404, 'Offering not found');
    if (!offering.course) throw new HttpError(400, 'An offering has no course');

    const label = offering.course.code;
    if (offering.status !== 'published') throw new HttpError(400, `${label} is not published`);
    if (String(offering.term) !== String(term)) {
      throw new HttpError(400, `${label} belongs to a different term`);
    }
    const eligible = offering.eligibleGroups.some((g) => g.major === major && g.semester === semester);
    if (!eligible) throw new HttpError(400, `${label} is not offered to ${major} semester ${semester}`);

    const slotIds = Array.isArray(raw.slotIds) ? raw.slotIds.map(String) : [];
    if (slotIds.length === 0) throw new HttpError(400, `Choose at least one slot for ${label}`);
    if (new Set(slotIds).size !== slotIds.length) {
      throw new HttpError(400, `A slot is chosen twice for ${label}`);
    }

    for (const slotId of slotIds) {
      const slot = mongoose.isValidObjectId(slotId) ? offering.slots.id(slotId) : null;
      if (!slot) throw new HttpError(400, `A chosen slot does not belong to ${label}`);

      const slotLabel = `${label} (${slot.type} group ${slot.groupNumber})`;
      const clash = placed.find(
        (p) => p.day === slot.day && p.startTime < slot.endTime && slot.startTime < p.endTime
      );
      if (clash) {
        throw new HttpError(400, `${slotLabel} clashes with ${clash.label} on ${slot.day}`);
      }
      placed.push({ day: slot.day, startTime: slot.startTime, endTime: slot.endTime, label: slotLabel });
    }

    built.push({ course: offering.course._id, offering: offering._id, slotIds });
  }

  return built;
}

// Fills in course and slot details so the page can show a real timetable.
async function expandTemplate(template) {
  await template.populate([
    { path: 'entries.course', select: 'code name creditHours' },
    { path: 'entries.offering', select: 'status instructors slots' },
  ]);
  const obj = template.toObject();
  obj.entries = obj.entries.map((e) => {
    const offering = e.offering;
    const wanted = new Set((e.slotIds || []).map(String));
    const slots = offering ? (offering.slots || []).filter((s) => wanted.has(String(s._id))) : [];
    return {
      course: e.course,
      offering: offering
        ? { _id: offering._id, status: offering.status, instructors: offering.instructors }
        : null,
      slots,
      outdated: slots.length !== wanted.size, // a chosen slot no longer exists
    };
  });
  return obj;
}

// GET /api/templates/available-offerings?term=&major=&semester=  (feeds the create form)
exports.getAvailableOfferings = async (req, res, next) => {
  try {
    const { term, major } = req.query;
    const semester = Number(req.query.semester);
    checkIdentity({ term, major, semester, studyGroup: 'x' });

    const offerings = await Offering.find({
      term,
      status: 'published',
      eligibleGroups: { $elemMatch: { major, semester } },
    }).populate('course', 'code name creditHours');

    res.json({ offerings });
  } catch (err) {
    next(err);
  }
};

// GET /api/templates?term=&major=&semester=
exports.listTemplates = async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.term) {
      if (!mongoose.isValidObjectId(req.query.term)) throw new HttpError(400, 'Invalid term id');
      filter.term = req.query.term;
    }
    if (req.query.major) filter.major = req.query.major;
    if (req.query.semester) filter.semester = Number(req.query.semester);

    const list = await StandardGroup.find(filter)
      .sort({ major: 1, semester: 1, studyGroup: 1 })
      .lean();

    res.json({
      templates: list.map(({ entries, ...rest }) => ({ ...rest, entriesCount: entries.length })),
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/templates/:id
exports.getTemplate = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid template id');
    const template = await StandardGroup.findById(req.params.id);
    if (!template) throw new HttpError(404, 'Template not found');
    res.json({ template: await expandTemplate(template) });
  } catch (err) {
    next(err);
  }
};

// POST /api/templates  (req 28 - create)
exports.createTemplate = async (req, res, next) => {
  try {
    const body = req.body || {};
    const semester = Number(body.semester);
    checkIdentity({ term: body.term, major: body.major, semester, studyGroup: body.studyGroup });

    if (!(await Term.exists({ _id: body.term }))) throw new HttpError(404, 'Term not found');

    const entries = await buildEntries(
      body.term,
      body.major,
      semester,
      body.entries === undefined ? [] : body.entries
    );

    const template = await StandardGroup.create({
      term: body.term,
      major: body.major,
      semester,
      studyGroup: body.studyGroup.trim(),
      entries,
      status: 'draft', // a template is published later with an update (req 29)
      createdBy: req.user._id,
    });

    res.status(201).json({ template: await expandTemplate(template) });
  } catch (err) {
    if (err.code === 11000) {
      return next(
        new HttpError(409, 'A template already exists for this term, major, semester and study group')
      );
    }
    next(err);
  }
};

// PUT /api/templates/:id  (req 29 - update courses/slots and/or publish)
// Term, major, semester and study group identify the template, so they cannot be changed here.
exports.updateTemplate = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid template id');
    const template = await StandardGroup.findById(req.params.id);
    if (!template) throw new HttpError(404, 'Template not found');

    const body = req.body || {};
    const status = body.status !== undefined ? body.status : template.status;
    if (!['draft', 'published'].includes(status)) {
      throw new HttpError(400, 'Status must be draft or published');
    }
    const changingCourses = body.entries !== undefined;
    const unpublishing = template.status === 'published' && status === 'draft';
    if (changingCourses || unpublishing) {
      const assigned = await StudentSchedule.countDocuments({ group: template._id });
      if (assigned > 0) {
        throw new HttpError(
          409,
          'Students are assigned to this template. Reassign them before changing its courses or unpublishing it.'
        );
      }
    }

    // Re-check against the offerings when the courses change, or when publishing.
    if (body.entries !== undefined || status === 'published') {
      const rawEntries =
        body.entries !== undefined
          ? body.entries
          : template.entries.map((e) => ({ offering: e.offering, slotIds: e.slotIds }));

      const built = await buildEntries(template.term, template.major, template.semester, rawEntries);
      if (status === 'published' && built.length === 0) {
        throw new HttpError(400, 'A template needs at least one course before it can be published');
      }
      template.entries = built;
    }

    template.status = status;
    await template.save();

    res.json({ template: await expandTemplate(template) });
  } catch (err) {
    next(err);
  }
};
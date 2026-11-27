// Owner: M7 - requirements 22 (create), 23 (view), 25 (update), 26 (delete), 27 (publish / unpublish) for course offerings.
const mongoose = require('mongoose');
const Offering = require('../models/Offering');
const Course = require('../models/Course');
const Term = require('../models/Term');
const { HttpError } = require('../middleware/errorHandler');
const {
  slotLabel,
  assertDeletable,
  validateUnpublish,
  findUsage,
  describeUsage,
  checkOfferingConflicts,
} = require('../services/offeringService');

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

// GET /api/offerings/:id   (administrator only) - one offering with all of its slots.
// Also says whether the offering / each slot can be deleted (req 26), so the page can explain it.
exports.getOffering = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid offering id');
    const offering = await Offering.findById(req.params.id)
      .populate('course', COURSE_FIELDS)
      .populate('term', TERM_FIELDS);
    if (!offering) throw new HttpError(404, 'Offering not found');

    const body = offering.toJSON();
    const offeringUsage = await findUsage(offering);
    const offeringUsed = describeUsage(offeringUsage);
    body.deleteBlockedReason = offeringUsed
      ? `Still used: ${offeringUsed}. Move or remove these assignments first.`
      : null;
    for (const slot of body.slots) {
      const usage = await findUsage(offering, offering.slots.id(slot._id));
      const used = describeUsage(usage);
      slot.deleteBlockedReason = used ? `Still used: ${used}. Move or remove these assignments first.` : null;
    }
    res.json(body);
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
    await checkOfferingConflicts(offering);
    await offering.save();

    res.status(201).json(await populateOffering(offering));
  } catch (err) {
    next(err);
  }
};

// ---------- Req 25: update an offering or one of its slots ----------
async function loadOffering(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid offering id');
  const offering = await Offering.findById(id);
  if (!offering) throw new HttpError(404, 'Offering not found');
  return offering;
}

// PUT /api/offerings/:id   (administrator only) - update the instructors, eligible groups and/or status.
// Slots are changed through the slot endpoints only, so a slot's id and assigned-student count are never reset.
exports.updateOffering = async (req, res, next) => {
  try {
    const offering = await loadOffering(req.params.id);

    // The course and term identify the offering, so they cannot be changed.
    const { course, term } = req.body;
    if ((course !== undefined && String(course) !== String(offering.course))
      || (term !== undefined && String(term) !== String(offering.term))) {
      throw new HttpError(400, 'The course and term of an offering cannot be changed. Delete it and create a new one.');
    }
    if (req.body.slots !== undefined) {
      throw new HttpError(400, 'Slots cannot be replaced here. Add, edit or delete them one at a time.');
    }

    const data = pickFields(req.body);
    if (data.instructors !== undefined) offering.instructors = data.instructors;
    if (data.eligibleGroups !== undefined) offering.eligibleGroups = data.eligibleGroups;

    if (req.body.status !== undefined) {
      const status = readStatus(req.body);
      if (status === 'draft' && offering.status === 'published') await assertCanUnpublish(offering);
      if (status === 'published' && offering.slots.length === 0) {
        throw new HttpError(400, 'Add at least one slot before publishing');
      }
      offering.status = status;
    }

    await offering.validate();
    await checkOfferingConflicts(offering); // a new instructor may now be teaching two things at once
    await offering.save();

    res.json(await populateOffering(offering));
  } catch (err) {
    next(err);
  }
};

// POST /api/offerings/:id/slots   (administrator only) - add a lecture, tutorial or lab slot
exports.addSlot = async (req, res, next) => {
  try {
    const offering = await loadOffering(req.params.id);
    const data = pickSlot(req.body);
    offering.slots.push(data);
    const added = offering.slots[offering.slots.length - 1];

    await offering.validate();
    await checkOfferingConflicts(offering, { onlySlotId: added._id });
    await offering.save();

    res.status(201).json(await populateOffering(offering));
  } catch (err) {
    next(err);
  }
};

// PUT /api/offerings/:id/slots/:slotId   (administrator only)
// Cannot create a timetable conflict, and cannot reduce the capacity below the assigned-student count.
// Only the editable fields are written, so the slot keeps its _id (Standard Groups and schedules point at it)
// and its assignedCount.
exports.updateSlot = async (req, res, next) => {
  try {
    const offering = await loadOffering(req.params.id);
    const slot = offering.slots.id(req.params.slotId);
    if (!slot) throw new HttpError(404, 'Slot not found');

    const data = pickSlot(req.body);
    if (data.maxCapacity !== undefined && Number(data.maxCapacity) < slot.assignedCount) {
      throw new HttpError(
        409,
        `Capacity cannot be lower than the ${slot.assignedCount} student(s) already assigned to ${slotLabel(slot)}.`
      );
    }

    slot.set(data); // assignedCount is never taken from the body
    await offering.validate();
    await checkOfferingConflicts(offering, { onlySlotId: slot._id });

    // One atomic write: dotted $set on the editable fields only, and only while the slot's assigned count
    // still fits the new capacity (a seat may have been taken since the document was loaded).
    const $set = {};
    Object.keys(data).forEach((f) => { $set[`slots.$[s].${f}`] = slot[f]; });
    const updated = await Offering.findOneAndUpdate(
      {
        _id: offering._id,
        slots: { $elemMatch: { _id: slot._id, assignedCount: { $lte: slot.maxCapacity } } },
      },
      { $set },
      { new: true, arrayFilters: [{ 's._id': slot._id }] }
    );
    if (!updated) {
      throw new HttpError(409, 'Capacity cannot be lower than the number of students assigned to this slot.');
    }

    res.json(await populateOffering(updated));
  } catch (err) {
    next(err);
  }
};

// ---------- Req 26: delete an offering or one of its slots ----------
// DELETE /api/offerings/:id   (administrator only)
exports.deleteOffering = async (req, res, next) => {
  try {
    const offering = await loadOffering(req.params.id);
    await populateOffering(offering);
    await assertDeletable(offering);

    const code = offering.course ? offering.course.code : 'Offering';
    await Offering.deleteOne({ _id: offering._id });
    res.json({ message: `${code} offering deleted` });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/offerings/:id/slots/:slotId   (administrator only)
exports.deleteSlot = async (req, res, next) => {
  try {
    const offering = await loadOffering(req.params.id);
    const slot = offering.slots.id(req.params.slotId);
    if (!slot) throw new HttpError(404, 'Slot not found');

    await populateOffering(offering);
    await assertDeletable(offering, slot);
    if (offering.slots.length === 1) {
      throw new HttpError(409, 'An offering must keep at least one slot. Delete the whole offering instead.');
    }

    // Only removes the slot while nobody is assigned to it (a seat may have been taken since it was loaded).
    const updated = await Offering.findOneAndUpdate(
      { _id: offering._id, slots: { $elemMatch: { _id: slot._id, assignedCount: 0 } } },
      { $pull: { slots: { _id: slot._id } } },
      { new: true }
    );
    if (!updated) throw new HttpError(409, 'Students were just assigned to this slot, so it cannot be deleted.');

    res.json(await populateOffering(updated));
  } catch (err) {
    next(err);
  }
};

// ---------- Req 27: publish / unpublish offerings ----------
const termName = (t) => `${t.season} ${t.academicYear}`;

async function assertCanUnpublish(offering) {
  const validation = await validateUnpublish(offering);
  if (!validation.canUnpublish) throw new HttpError(409, validation.reason);
}

function readStatus(body) {
  if (!STATUSES.includes(body.status)) throw new HttpError(400, 'Status must be published or draft');
  return body.status;
}

// PATCH /api/offerings/:id/status   (administrator only)   body: { status: "published" | "draft" }
exports.setOfferingStatus = async (req, res, next) => {
  try {
    const status = readStatus(req.body);
    const offering = await loadOffering(req.params.id);
    await offering.populate('course', COURSE_FIELDS);
    await offering.populate('term', TERM_FIELDS);

    if (offering.status === status) {
      throw new HttpError(409, `This offering is already ${status === 'published' ? 'published' : 'a draft'}`);
    }
    if (status === 'published' && offering.slots.length === 0) {
      throw new HttpError(400, 'Add at least one slot before publishing');
    }
    if (status === 'draft') await assertCanUnpublish(offering);

    offering.status = status;
    await offering.save();
    res.json(offering);
  } catch (err) {
    next(err);
  }
};

// PATCH /api/offerings/term/:termId/status   (administrator only)   body: { status: "published" | "draft" }
// Publishes every draft offering of the term, or unpublishes every published one.
exports.setTermStatus = async (req, res, next) => {
  try {
    const status = readStatus(req.body);
    if (!mongoose.isValidObjectId(req.params.termId)) throw new HttpError(400, 'Invalid term');

    const term = await Term.findById(req.params.termId);
    if (!term) throw new HttpError(404, 'Term not found');

    const from = status === 'published' ? 'draft' : 'published';
    const offerings = await Offering.find({ term: term._id, status: from })
      .populate('course', 'code')
      .populate('term', TERM_FIELDS);
    if (offerings.length === 0) {
      throw new HttpError(409, `There are no ${from === 'draft' ? 'draft' : 'published'} offerings in ${termName(term)}`);
    }

    if (status === 'draft') {
      // All or nothing: if any offering is in use, none of them is unpublished.
      const blocked = [];
      for (const offering of offerings) {
        const validation = await validateUnpublish(offering);
        if (!validation.canUnpublish) blocked.push(validation.reason.replace(/^Cannot unpublish /, ''));
      }
      if (blocked.length) {
        const shown = blocked.slice(0, 3).join(' ');
        const more = blocked.length > 3 ? ` ${blocked.length - 3} more offering(s) are also in use.` : '';
        throw new HttpError(409, `Cannot unpublish ${termName(term)}: ${blocked.length} offering(s) are in use. ${shown}${more}`);
      }
    }

    await Offering.updateMany({ _id: { $in: offerings.map((o) => o._id) } }, { status });
    res.json({
      message: `${offerings.length} offering(s) ${status === 'published' ? 'published' : 'unpublished'} for ${termName(term)}`,
      count: offerings.length,
    });
  } catch (err) {
    next(err);
  }
};

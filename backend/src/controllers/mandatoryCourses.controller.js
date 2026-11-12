// Owner: M10 - Requirement 63: select the mandatory courses to include in an advising student's draft.
// Mandatory courses are selected before other courses and use up the student's credit hours.
// The rules live in services/mandatoryCourses.js; this file loads data, calls them and saves.
const mongoose = require('mongoose');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { releaseSeat } = require('../services/slotCapacity');
const { getMandatorySelection, getActiveExtraHours } = require('../services/mandatoryCourses');
const { getAllowance } = require('../services/creditHours');

const COURSE_FIELDS = 'code name creditHours type';
const idOf = (v) => String(v && v._id ? v._id : v);

async function loadContext(scheduleId) {
  if (!mongoose.isValidObjectId(scheduleId)) throw new HttpError(400, 'Invalid schedule id');
  const schedule = await AdvisingSchedule.findById(scheduleId).populate('courses.course', COURSE_FIELDS).lean();
  if (!schedule) throw new HttpError(404, 'Schedule not found');

  const student = await User.findById(schedule.student).lean();
  if (!student || student.role !== 'student' || student.studentType !== 'advising') {
    throw new HttpError(404, 'Advising student not found');
  }
  const term = await Term.findById(schedule.term).lean();
  if (!term) throw new HttpError(404, 'Academic term not found');

  return { schedule, student, term };
}

// GET /api/mandatory-courses/:scheduleId
// The student's mandatory courses for this draft, which ones are selected, and the credit hours.
exports.getSelection = async (req, res, next) => {
  try {
    const { schedule, student, term } = await loadContext(req.params.scheduleId);
    const { candidates, hours } = await getMandatorySelection(student, term, schedule);
    res.json({
      scheduleId: schedule._id,
      status: schedule.status,
      version: schedule.version,
      term: { _id: term._id, season: term.season, academicYear: term.academicYear },
      candidates,
      hours,
    });
  } catch (err) {
    next(err);
  }
};

// PUT /api/mandatory-courses/:scheduleId   body: { courseIds: [...], version? }
// Replaces the mandatory courses on the draft with the selected ones. Non-mandatory courses stay.
exports.saveSelection = async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!Array.isArray(body.courseIds)) throw new HttpError(400, 'courseIds must be a list');
    const selectedIds = [...new Set(body.courseIds.map(String))];

    const { schedule, student, term } = await loadContext(req.params.scheduleId);
    if (schedule.status !== 'draft') {
      throw new HttpError(409, `This schedule is ${schedule.status}; reopen it before editing`);
    }
    if (Number.isInteger(body.version) && body.version !== schedule.version) {
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }

    const { candidates } = await getMandatorySelection(student, term, schedule);
    const byId = new Map(candidates.map((c) => [idOf(c._id), c]));

    for (const id of selectedIds) {
      const candidate = byId.get(id);
      if (!candidate) throw new HttpError(400, 'Only the student\'s mandatory courses can be selected here');
      if (!candidate.selectable) throw new HttpError(400, `${candidate.code}: ${candidate.notSelectableReason}`);
    }

    // A course already on the draft as non-mandatory becomes mandatory (keeps its slots).
    const selected = new Set(selectedIds);
    const kept = [];
    const removed = [];
    for (const entry of schedule.courses) {
      const id = idOf(entry.course);
      const plain = { ...entry, course: id };
      if (selected.has(id)) {
        kept.push({ ...plain, mandatory: true });
        selected.delete(id);
      } else if (entry.mandatory) {
        removed.push(plain);
      } else {
        kept.push(plain);
      }
    }
    for (const id of selected) {
      kept.push({ course: id, offering: byId.get(id).offering, mandatory: true, extraHours: false, slots: [] });
    }

    // Mandatory courses use up the hours first: they alone must fit in allowed + active extra hours,
    // and so must the whole draft.
    const hoursOf = (id) => byId.get(id)?.creditHours
      ?? schedule.courses.find((e) => idOf(e.course) === id)?.course?.creditHours ?? 0;
    const mandatoryHours = kept.filter((e) => e.mandatory).reduce((s, e) => s + hoursOf(idOf(e.course)), 0);
    const totalHours = kept.reduce((s, e) => s + hoursOf(idOf(e.course)), 0);
    const limit = getAllowance(student).allowed + (await getActiveExtraHours(student._id, term._id));

    if (mandatoryHours > limit) {
      throw new HttpError(
        400,
        `The selected mandatory courses need ${mandatoryHours} hours, but the student is allowed ${limit}. ` +
          'Deselect a course or request extra hours.'
      );
    }
    if (totalHours > limit) {
      throw new HttpError(
        400,
        `With these mandatory courses the draft would have ${totalHours} of ${limit} hours. ` +
          'Remove a non-mandatory course first.'
      );
    }

    // Atomic: only saves if nobody changed the draft since it was loaded.
    const updated = await AdvisingSchedule.findOneAndUpdate(
      { _id: schedule._id, status: 'draft', version: schedule.version },
      { $set: { courses: kept }, $inc: { version: 1 } },
      { new: true, runValidators: true }
    )
      .populate('courses.course', COURSE_FIELDS)
      .lean();
    if (!updated) {
      throw new HttpError(409, 'The draft changed while you were editing it. Reload and try again');
    }

    // Free the seats held by mandatory courses that were deselected.
    for (const entry of removed) {
      for (const slot of entry.slots || []) await releaseSeat(entry.offering, slot.slotId);
    }

    const result = await getMandatorySelection(student, term, updated);
    res.json({
      message: 'Mandatory courses saved.',
      schedule: updated,
      candidates: result.candidates,
      hours: result.hours,
    });
  } catch (err) {
    next(err);
  }
};

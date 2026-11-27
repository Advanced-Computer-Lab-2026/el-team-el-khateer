const mongoose = require('mongoose');
const StandardGroup = require('../models/StandardGroup');
const StudentSchedule = require('../models/StudentSchedule');
const Offering = require('../models/Offering');
const Term = require('../models/Term'); // CHECK: file name in backend/src/models
const User = require('../models/User');
const SwapRequest = require('../models/SwapRequest');
const { HttpError } = require('../middleware/errorHandler');

const MAJORS = ['CS', 'DMET'];

// StudentSchedule.term (M9) is a string, but templates use a Term id.
// CHECK against backend/src/models/Term.js and adjust the field names to match.
function termLabel(term) {
  if (!term) throw new HttpError(404, 'Term not found');
  return `${term.season} ${term.academicYear}`;
}

// Reads the group's template and checks it can be used right now.
async function loadPlan(group) {
  const offerings = await Offering.find({
    _id: { $in: group.entries.map((e) => e.offering) },
  }).populate('course', 'code name');
  const byId = new Map(offerings.map((o) => [String(o._id), o]));

  return group.entries.map((entry) => {
    const offering = byId.get(String(entry.offering));
    if (!offering || !offering.course) {
      throw new HttpError(409, 'The template uses an offering that no longer exists. Update the template first.');
    }
    const label = offering.course.code;
    if (offering.status !== 'published') {
      throw new HttpError(409, `${label} is no longer published. Update the template first.`);
    }
    const slots = entry.slotIds.map((id) => offering.slots.id(id));
    if (slots.some((s) => !s)) {
      throw new HttpError(409, `A slot of ${label} no longer exists. Update the template first.`);
    }
    return { offering, label, slots };
  });
}

// Adds (+1) or removes (-1) one seat on one slot. Returns false if it could not (full, or already 0).
async function changeCount(offeringId, slot, delta) {
  const slotFilter =
    delta > 0
      ? { 's._id': slot._id, 's.assignedCount': { $lt: slot.maxCapacity } }
      : { 's._id': slot._id, 's.assignedCount': { $gt: 0 } };
  const result = await Offering.updateOne(
    { _id: offeringId },
    { $inc: { 'slots.$[s].assignedCount': delta } },
    { arrayFilters: [slotFilter] }
  );
  return result.modifiedCount === 1;
}

// Takes one seat on every slot in the plan. If any slot is full, it undoes what it did and throws.
async function takeSeats(plan) {
  const done = [];
  for (const { offering, label, slots } of plan) {
    for (const slot of slots) {
      const ok = await changeCount(offering._id, slot, 1);
      if (!ok) {
        for (const d of done) await changeCount(d.offeringId, d.slot, -1);
        throw new HttpError(409, `${label} (${slot.type} group ${slot.groupNumber}) is full`);
      }
      done.push({ offeringId: offering._id, slot });
    }
  }
}

// Gives the seats back. Never throws, because a seat that is already 0 is not an error here.
async function releaseSeats(plan) {
  for (const { offering, slots } of plan) {
    for (const slot of slots) {
      await changeCount(offering._id, slot, -1);
    }
  }
}

// Assigns one student. Returns 'assigned', 'reassigned' or 'unchanged', or throws.
async function assignOne(student, group, label) {
  if (student.role !== 'student' || student.studentType !== 'normal') {
    throw new HttpError(400, 'Only normal students can be assigned to a standard group');
  }
  if (student.major !== group.major || student.currentSemester !== group.semester) {
    throw new HttpError(
      400,
      `Student is ${student.major} semester ${student.currentSemester}, but the group is ${group.major} semester ${group.semester}`
    );
  }

  const existing = await StudentSchedule.findOne({ student: student._id, term: label });
  if (existing && String(existing.group) === String(group._id)) return 'unchanged';
  const oldGroupId = existing ? existing.group : null;

  const plan = await loadPlan(group);
  await takeSeats(plan);

  // Same shape as M9's StudentSchedule.entries (our "room" is her "location").
  const entries = plan.map(({ offering, slots }) => ({
    course: offering.course._id,
    slots: slots.map((s) => ({
      type: s.type,
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.room,
    })),
  }));

  try {
    if (existing) {
      existing.group = group._id;
      existing.entries = entries;
      existing.studentType = 'normal';
      existing.status = 'processed';
      await existing.save();
    } else {
      await StudentSchedule.create({
        student: student._id,
        studentType: 'normal',
        term: label,
        status: 'processed',
        group: group._id,
        entries,
      });
    }
  } catch (err) {
    await releaseSeats(plan); // undo the seats we just took
    throw err;
  }

  // Reassignment: give the old group's seats back.
  if (oldGroupId) {
    const oldGroup = await StandardGroup.findById(oldGroupId);
    if (oldGroup) {
      try {
        await releaseSeats(await loadPlan(oldGroup));
      } catch (err) {
        // The old template is out of date, so its seats cannot be worked out. The new assignment stays.
      }
    }
  }

  // Reassignment: the student's group changed outside their swap request, so an Open request
  // (which still names their old group) is closed as Withdrawn.
  if (existing) {
    try {
      await SwapRequest.updateMany(
        { requester: student._id, status: 'Open', term: label },
        { $set: { status: 'Withdrawn', withdrawnAt: new Date() } }
      );
    } catch (err) {
      // The reassignment itself succeeded; a stale request is also caught when someone tries to complete it.
    }
  }

  await User.updateOne({ _id: student._id }, { studyGroup: group.studyGroup });
  return existing ? 'reassigned' : 'assigned';
}

// POST /api/templates/:id/assign   body: { studentIds: [...] }   (req 30)
exports.assignStudents = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid template id');

    const group = await StandardGroup.findById(id).populate('term');
    if (!group) throw new HttpError(404, 'Template not found');
    if (group.status !== 'published') {
      throw new HttpError(400, 'Students can only be assigned to a published template');
    }

    const studentIds = req.body && req.body.studentIds;
    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      throw new HttpError(400, 'studentIds must be a non-empty list');
    }
    if (studentIds.length > 200) throw new HttpError(400, 'At most 200 students at a time');
    if (studentIds.some((sid) => !mongoose.isValidObjectId(sid))) {
      throw new HttpError(400, 'studentIds contains an invalid id');
    }

    const unique = [...new Set(studentIds.map(String))];
    const label = termLabel(group.term);
    const students = await User.find({ _id: { $in: unique } });
    const byId = new Map(students.map((s) => [String(s._id), s]));

    // Each student succeeds or fails on its own, so one problem never blocks the rest.
    const results = [];
    for (const sid of unique) {
      const student = byId.get(sid);
      if (!student) {
        results.push({ studentId: sid, status: 'failed', message: 'Student not found' });
        continue;
      }
      try {
        const status = await assignOne(student, group, label);
        results.push({ studentId: sid, fullName: student.fullName, status });
      } catch (err) {
        results.push({ studentId: sid, fullName: student.fullName, status: 'failed', message: err.message });
      }
    }

    res.json({ results });
  } catch (err) {
    next(err);
  }
};

// GET /api/templates/:id/students  (students currently assigned to this group)
exports.getGroupStudents = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid template id');
    if (!(await StandardGroup.exists({ _id: id }))) throw new HttpError(404, 'Template not found');

    const schedules = await StudentSchedule.find({ group: id }).populate(
      'student',
      'fullName email studentId major currentSemester studyGroup'
    );
    res.json({ students: schedules.filter((s) => s.student).map((s) => s.student) });
  } catch (err) {
    next(err);
  }
};

// GET /api/templates/assignable-students?term=&major=&semester=
// Normal students of that major and semester, with the group they have for that term (if any).
exports.getAssignableStudents = async (req, res, next) => {
  try {
    const { term, major } = req.query;
    const semester = Number(req.query.semester);
    if (!mongoose.isValidObjectId(term)) throw new HttpError(400, 'A valid term is required');
    if (!MAJORS.includes(major)) throw new HttpError(400, 'Major must be CS or DMET');
    if (!Number.isInteger(semester) || semester < 1 || semester > 10) {
      throw new HttpError(400, 'Semester must be a whole number from 1 to 10');
    }

    const termDoc = await Term.findById(term);
    const label = termLabel(termDoc);

    const students = await User.find({
      role: 'student',
      studentType: 'normal',
      isActive: true,
      major,
      currentSemester: semester,
    })
      .select('fullName email studentId studyGroup')
      .sort({ fullName: 1 })
      .lean();

    const schedules = await StudentSchedule.find({
      term: label,
      student: { $in: students.map((s) => s._id) },
    })
      .populate('group', 'studyGroup status')
      .lean();
    const groupOf = new Map(schedules.map((s) => [String(s.student), s.group]));

    res.json({
      students: students.map((s) => {
        const g = groupOf.get(String(s._id));
        return { ...s, currentGroup: g ? { _id: g._id, studyGroup: g.studyGroup } : null };
      }),
    });
  } catch (err) {
    next(err);
  }
};
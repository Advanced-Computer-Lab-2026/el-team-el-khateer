const mongoose = require('mongoose');
const Offering = require('../models/Offering');
const Term = require('../models/Term');
const { HttpError } = require('../middleware/errorHandler');

function termSummary(term) {
  return {
    _id: String(term._id),
    season: term.season,
    academicYear: term.academicYear,
  };
}

function courseId(offering) {
  return String(offering.course && offering.course._id ? offering.course._id : offering.course);
}

function courseCode(offering) {
  return offering.course && offering.course.code
    ? offering.course.code
    : offering.courseCode || 'Unknown course';
}

function sameRoom(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

function sharedInstructor(a, b) {
  const right = new Set((b || []).map((name) => String(name).trim().toLowerCase()).filter(Boolean));
  return [...new Set((a || []).map((name) => String(name).trim()).filter(Boolean))]
    .find((name) => right.has(name.toLowerCase())) || null;
}

function overlaps(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

function collectConflicts(existingOfferings, copiedOfferings) {
  const conflicts = [];
  const seen = new Set();

  function add(conflict) {
    const key = [
      conflict.type,
      conflict.courseCode,
      conflict.withCourseCode,
      conflict.day,
      conflict.startTime,
      conflict.endTime,
      conflict.room || '',
      conflict.instructor || '',
    ].join('|');
    if (!seen.has(key)) {
      seen.add(key);
      conflicts.push(conflict);
    }
  }

  function compare(left, right) {
    const instructor = sharedInstructor(left.instructors, right.instructors);

    for (const leftSlot of left.slots || []) {
      for (const rightSlot of right.slots || []) {
        if (!overlaps(leftSlot, rightSlot)) continue;
        const overlapStart = leftSlot.startTime > rightSlot.startTime ? leftSlot.startTime : rightSlot.startTime;
        const overlapEnd = leftSlot.endTime < rightSlot.endTime ? leftSlot.endTime : rightSlot.endTime;

        if (leftSlot.room && sameRoom(leftSlot.room, rightSlot.room)) {
          add({
            type: 'room',
            courseCode: courseCode(left),
            withCourseCode: courseCode(right),
            room: leftSlot.room,
            day: leftSlot.day,
            startTime: overlapStart,
            endTime: overlapEnd,
            message: `${courseCode(left)} and ${courseCode(right)} use room ${leftSlot.room} at overlapping times.`,
          });
        }

        if (instructor) {
          add({
            type: 'instructor',
            courseCode: courseCode(left),
            withCourseCode: courseCode(right),
            instructor,
            day: leftSlot.day,
            startTime: overlapStart,
            endTime: overlapEnd,
            message: `${instructor} is assigned to ${courseCode(left)} and ${courseCode(right)} at overlapping times.`,
          });
        }
      }
    }
  }

  for (let i = 0; i < copiedOfferings.length; i++) {
    const copied = copiedOfferings[i];
    for (const existing of existingOfferings) compare(copied, existing);
    for (let j = 0; j < i; j++) compare(copied, copiedOfferings[j]);
  }

  return conflicts;
}

function copyOfferingData(source, targetTermId) {
  return {
    course: source.course._id || source.course,
    term: targetTermId,
    status: 'draft',
    instructors: [...(source.instructors || [])],
    eligibleGroups: (source.eligibleGroups || []).map((group) => ({
      major: group.major,
      semester: group.semester,
    })),
    slots: (source.slots || []).map((slot) => ({
      type: slot.type,
      groupNumber: slot.groupNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      maxCapacity: slot.maxCapacity,
      // A new term starts with no assigned students or carried-over history.
      assignedCount: 0,
    })),
  };
}

async function duplicateOfferings(sourceTermId, targetTermId) {
  if (!mongoose.isValidObjectId(sourceTermId) || !mongoose.isValidObjectId(targetTermId)) {
    throw new HttpError(400, 'Valid sourceTermId and targetTermId are required');
  }
  if (String(sourceTermId) === String(targetTermId)) {
    throw new HttpError(400, 'Choose two different academic terms');
  }

  const [sourceTerm, targetTerm] = await Promise.all([
    Term.findById(sourceTermId),
    Term.findById(targetTermId),
  ]);
  if (!sourceTerm) throw new HttpError(404, 'Source academic term not found');
  if (!targetTerm) throw new HttpError(404, 'Target academic term not found');
  if (targetTerm.termStart <= sourceTerm.termStart) {
    throw new HttpError(400, 'Target term must be later than the source term');
  }

  const [sourceOfferings, existingTargetOfferings] = await Promise.all([
    Offering.find({ term: sourceTerm._id }).populate('course', 'code name').sort({ _id: 1 }).lean(),
    Offering.find({ term: targetTerm._id }).populate('course', 'code name').lean(),
  ]);

  const alreadyOffered = new Set(existingTargetOfferings.map(courseId));
  const skipped = [];
  const created = [];

  for (const source of sourceOfferings) {
    const code = courseCode(source);
    if (!source.course) {
      skipped.push({ courseCode: code, reason: 'The source course no longer exists' });
      continue;
    }
    if (alreadyOffered.has(courseId(source))) {
      skipped.push({ courseCode: code, reason: 'Already offered in the target term' });
      continue;
    }

    try {
      const offering = await Offering.create(copyOfferingData(source, targetTerm._id));
      created.push({
        _id: String(offering._id),
        course: source.course,
        courseCode: code,
        term: targetTerm._id,
        status: 'draft',
        instructors: [...(source.instructors || [])],
        slots: (source.slots || []).map((slot) => ({
          type: slot.type,
          groupNumber: slot.groupNumber,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.room,
          maxCapacity: slot.maxCapacity,
          assignedCount: 0,
          remainingCapacity: slot.maxCapacity,
        })),
      });
      alreadyOffered.add(courseId(source));
    } catch (err) {
      // The unique course/term index also protects against concurrent copy requests.
      if (err.code === 11000) {
        skipped.push({ courseCode: code, reason: 'Already offered in the target term' });
        alreadyOffered.add(courseId(source));
        continue;
      }
      throw err;
    }
  }

  const copiedForConflictCheck = created.map((item) => ({ ...item, course: { code: item.courseCode } }));
  const conflicts = collectConflicts(existingTargetOfferings, copiedForConflictCheck);

  return {
    sourceTerm: termSummary(sourceTerm),
    targetTerm: termSummary(targetTerm),
    copied: created.map(({ _id, courseCode: code, status, slots }) => ({
      _id,
      courseCode: code,
      status,
      slotCount: slots.length,
    })),
    skipped,
    conflicts,
  };
}

module.exports = { duplicateOfferings };

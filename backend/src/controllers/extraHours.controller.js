// Owner: M2 - requirement 83: an advisor requests extra credit hours for one of their advising students.
// Rules are in services/extraHoursRules.js; this file only loads data, calls them and saves.
const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const AcademicRecord = require('../models/AcademicRecord');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const { getRemainingCourses, getPassedRecords } = require('../services/remainingCourses');
const rules = require('../services/extraHoursRules');
const eventBus = require('../services/eventBus');

// Accepts the database _id or the GUC student number (64-10001), like the schedule builder.
// Only the student's own assigned advisor can request extra hours for them.
async function findMyAdvisingStudent(studentId, advisor) {
  if (!studentId) throw new HttpError(400, 'studentId is required');
  const student = mongoose.isValidObjectId(studentId)
    ? await User.findById(studentId)
    : await User.findOne({ studentId: String(studentId).trim() });

  if (!student || student.role !== 'student' || student.studentType !== 'advising') {
    throw new HttpError(404, 'Advising student not found');
  }
  if (!student.isActive) throw new HttpError(400, 'This student account is deactivated');
  if (advisor.isInAdvisingSystem === false) {
    throw new HttpError(403, 'You are no longer in the advising system');
  }
  if (!student.advisor || String(student.advisor) !== String(advisor._id)) {
    throw new HttpError(403, 'You can only request extra hours for your own advising students');
  }
  if (!Number.isFinite(student.currentSemester)) {
    throw new HttpError(400, "This student's current semester is not set, so the allowance cannot be calculated");
  }
  return student;
}

// Everything the rules need about this student for this term.
// excludeRequestId: leave one request out of "already requested" (used when the coordinator re-checks
// that request before approving it, req 87).
async function loadContext(student, term, { excludeRequestId } = {}) {
  const records = (
    await AcademicRecord.find({ student: student._id }).populate('course', '_id type').lean()
  ).filter((r) => r.course);

  // Courses of the major not passed and not current (M10's definition, the same as Academic history).
  const remaining = await getRemainingCourses(student, records);

  // A course is "repeated" when the student already finished an attempt at it. Passed courses are never
  // remaining, so a repeated course is always one the student failed.
  const attempted = new Set(records.filter((r) => r.status === 'completed').map((r) => String(r.course._id)));

  // Electives already passed or being taken now count toward the 4 electives needed to graduate.
  const electivesDone = new Set(
    [...getPassedRecords(records), ...records.filter((r) => r.status === 'current')]
      .filter((r) => r.course.type === 'elective')
      .map((r) => String(r.course._id))
  ).size;

  const oneYear = rules.checkOneYear(remaining, { electivesDone });
  const limit = rules.getExtraHoursLimit(student, oneYear, term.season);

  const termRequests = (
    await ExtraHoursRequest.find({ student: student._id, term: term._id }).sort({ createdAt: -1 }).lean()
  ).filter((r) => !excludeRequestId || String(r._id) !== String(excludeRequestId));
  const alreadyRequested = termRequests
    .filter(rules.countsTowardLimit)
    .reduce((sum, r) => sum + r.hours, 0);
  const pendingRequest = termRequests.find((r) => r.status === 'pending') || null;

  // Requestable courses: remaining courses that run this season (odd courses in Winter, even courses in
  // Spring). Electives only while the student still needs some of the 4.
  const requestable = remaining.filter(
    (c) => rules.isOfferedInSeason(c, term.season) && (c.type !== 'elective' || oneYear.neededElectives > 0)
  );

  const courses = requestable.map((c) => {
    const repeated = attempted.has(String(c._id));
    return {
      _id: c._id,
      code: c.code,
      name: c.name,
      type: c.type,
      creditHours: c.creditHours,
      recommendedSemester: c.recommendedSemester,
      offeringSeasons: c.offeringSeasons,
      repeated,
      // Price per hour, and the price if all of the course's credit hours are requested.
      ...rules.priceCourse({ hours: c.creditHours, repeated }),
    };
  });

  return { limit, alreadyRequested, pendingRequest, courses };
}

function studentInfo(student) {
  return {
    id: student._id,
    fullName: student.fullName,
    studentId: student.studentId,
    major: student.major,
    currentSemester: student.currentSemester,
    gpa: student.gpa,
    academicStanding: student.academicStanding,
  };
}

function termInfo(term) {
  return { _id: term._id, season: term.season, academicYear: term.academicYear, advisingDeadline: term.advisingDeadline };
}

// Shared with extraHoursReview.controller.js (req 87 re-checks a request before approving it).
exports.loadContext = loadContext;

// GET /api/extra-hours/student/:studentId/options
// Everything the request form needs: allowance, limit, hours left and the courses with their price.
exports.getRequestOptions = async (req, res, next) => {
  try {
    const student = await findMyAdvisingStudent(req.params.studentId, req.user);
    const term = req.term; // set by requireBeforeDeadline('advisingDeadline')
    const { limit, alreadyRequested, pendingRequest, courses } = await loadContext(student, term);

    res.json({
      student: studentInfo(student),
      term: termInfo(term),
      limit,
      alreadyRequested,
      hoursLeft: Math.max(0, limit.maxExtra - alreadyRequested),
      pendingRequest,
      prices: { ...rules.PRICE_PER_HOUR, currency: rules.CURRENCY },
      courses,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/extra-hours   (req 83: "specify the courses and requested hours")
// body: { studentId, courses: [{ courseId, hours }], reason, term? }
exports.createRequest = async (req, res, next) => {
  try {
    const body = req.body || {};
    const student = await findMyAdvisingStudent(body.studentId, req.user);
    const term = req.term;

    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason) throw new HttpError(400, 'Please give a reason for the extra hours');

    const items = Array.isArray(body.courses) ? body.courses : [];
    if (items.length === 0) throw new HttpError(400, 'Select at least one course');
    const courseIds = items.map((item) => String(item && item.courseId));
    if (new Set(courseIds).size !== courseIds.length) throw new HttpError(400, 'A course is selected more than once');

    const { limit, alreadyRequested, pendingRequest, courses } = await loadContext(student, term);

    if (pendingRequest) {
      throw new HttpError(409, 'This student already has a pending extra-hours request for this term. Wait for the decision or withdraw it first.');
    }

    // Only courses the student still needs can be requested; prices come from the server, never the client.
    const byId = new Map(courses.map((c) => [String(c._id), c]));
    const unknown = courseIds.filter((id) => !byId.has(id));
    if (unknown.length) {
      throw new HttpError(
        400,
        `Some selected courses cannot be requested: only the student's remaining courses that run in ${term.season} can be (not passed, not currently taken, in the major${
          term.season === 'Spring' ? ', even semester' : term.season === 'Winter' ? ', odd semester' : ''
        })`
      );
    }
    const requested = items.map((item) => {
      const c = byId.get(String(item.courseId));
      const hours = Number(item.hours);
      if (!rules.checkCourseHours(hours, c.creditHours)) {
        throw new HttpError(400, `Requested hours for ${c.code} must be a whole number from 1 to ${c.creditHours}`);
      }
      return { course: c._id, code: c.code, name: c.name, creditHours: c.creditHours, hours, repeated: c.repeated };
    });
    const priced = rules.priceRequest(requested);

    const errors = rules.checkRequest({ limit, alreadyRequested, hours: priced.hours });
    if (errors.length) throw new HttpError(400, errors.join(' '));

    const request = await ExtraHoursRequest.create({
      student: student._id,
      advisor: req.user._id,
      term: term._id,
      courses: priced.courses,
      hours: priced.hours,
      amount: priced.amount,
      currency: priced.currency,
      reason,
      allowance: {
        standard: limit.standard,
        allowed: limit.allowed,
        isProbation: limit.isProbation,
        alreadyRequested,
        maxTotal: limit.maxTotal,
        maxExtra: limit.maxExtra,
        graduatingWithinYear: limit.graduatingWithinYear,
        remainingHours: limit.remainingHours,
        neededElectives: limit.neededElectives,
      },
    });

    // M2's notification listener tells the coordinators (docs/EVENTS.md).
    eventBus.emit('extrahours.requested', {
      requestId: String(request._id),
      studentId: String(student._id),
      advisorId: String(req.user._id),
    });

    res.status(201).json({ request, student: studentInfo(student), term: termInfo(term) });
  } catch (err) {
    if (err.code === 11000) {
      return next(new HttpError(409, 'This student already has a pending extra-hours request for this term'));
    }
    next(err);
  }
};

// PATCH /api/extra-hours/:id/withdraw   (req 96)
// The advisor who made the request withdraws it before the Coordinator decides. The status check is part of
// the update, so a request approved, rejected, paid, deferred, cancelled or already withdrawn in the meantime
// can never be withdrawn (approved requests use the cancellation / refund flow, req 102).
exports.withdrawRequest = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, 'Invalid request id');

    const request = await ExtraHoursRequest.findOneAndUpdate(
      { _id: req.params.id, advisor: req.user._id, status: 'pending' },
      { $set: { status: 'withdrawn', withdrawnAt: new Date() } },
      { new: true }
    );
    if (!request) {
      const existing = await ExtraHoursRequest.findById(req.params.id).select('advisor status').lean();
      if (!existing) throw new HttpError(404, 'Extra-hours request not found');
      if (String(existing.advisor) !== String(req.user._id)) {
        throw new HttpError(403, 'Only the advisor who made this request can withdraw it');
      }
      const hint = existing.status === 'approved' ? ' Use the cancellation flow instead.' : '';
      throw new HttpError(409, `Only a pending request can be withdrawn. This request is ${existing.status}.${hint}`);
    }

    eventBus.emit('extrahours.withdrawn', {
      requestId: String(request._id),
      studentId: String(request.student),
      advisorId: String(req.user._id),
    });
    res.json({ message: 'The extra-hours request was withdrawn', request });
  } catch (err) {
    next(err);
  }
};

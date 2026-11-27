// Owner: M3 - requirement 108: an advisor requests an exit exam for one of their advising students who has
// exactly one remaining failed course that cannot be repeated before graduation. The request identifies the
// course and explains why it cannot be placed in the next Winter, Spring or Summer term.
// "Failed" and "remaining" come from M10's services/remainingCourses.js - never re-implemented here.
const mongoose = require('mongoose');
const ExitExamRequest = require('../models/ExitExamRequest');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const {
  loadStudentCourses,
  getTermSlots,
  getSlotLimits,
} = require('../services/graduationPlanValidator');
const eventBus = require('../services/eventBus');

// Requests that still block a new one for the same course (a rejected one does not).
const OPEN_STATUSES = ['pending', 'approved'];

// Accepts the database _id or the GUC student number (64-10001), like the extra-hours form.
// Only the student's own assigned advisor can request an exit exam for them.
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
    throw new HttpError(403, 'You can only request an exit exam for your own advising students');
  }
  return student;
}

// The student's remaining failed courses: still remaining (not passed, not currently taken) AND the
// student finished an attempt whose final grade is failing. Each one carries the grade of the last attempt.
// The logic lives in services/graduationPlanValidator.js so the graduation plan uses the same definition.
async function getFailedRemainingCourses(student) {
  return (await loadStudentCourses(student)).failed;
}

// Why this student cannot get an exit exam right now ({ status, message }), or null if they can.
function eligibilityProblem(failedCourses, requests) {
  if (failedCourses.length === 0) {
    return { status: 400, message: 'This student has no remaining failed course, so an exit exam cannot be requested' };
  }
  if (failedCourses.length > 1) {
    const codes = failedCourses.map((c) => c.code).join(', ');
    return {
      status: 400,
      message: `An exit exam needs exactly one remaining failed course, and this student has ${failedCourses.length} (${codes})`,
    };
  }
  const course = failedCourses[0];
  const open = requests.find(
    (r) => String(r.course) === String(course._id) && OPEN_STATUSES.includes(r.status)
  );
  if (open) {
    return { status: 409, message: `An exit-exam request for ${course.code} is already ${open.status}` };
  }
  return null;
}

// Req 108: an exit exam is only for a course that cannot be placed in the next Winter, Spring or Summer term,
// "such as the course not being offered or no valid placement remaining". So the check uses the WHOLE plan,
// not the course alone: the student's other remaining courses also need room in the same three terms.
// The rules are the graduation plan's (graduationPlanValidator.checkPlan): a course goes only in a season it
// is offered in, a remaining prerequisite must be in an earlier term, each term stays within its hour limit,
// every required remaining course is placed and the electives still needed are placed.
//
// canFitAll tries every placement (backtracking) and answers: can ALL the remaining courses fit in the three
// terms? excludeId leaves one course out (the course the exit exam would cover).
// Returns true, false, or null when the search is too big to finish (then nothing is blocked).
const MAX_SEARCH_STEPS = 200000;

function canFitAll({ remaining, electivesNeeded }, slots, limits, excludeId = null) {
  const exclude = excludeId ? String(excludeId) : null;
  const courses = remaining.filter((c) => String(c._id) !== exclude);
  const byId = new Map(courses.map((c) => [String(c._id), c]));
  const remainingPre = (c) =>
    (c.prerequisites || []).map((p) => String(p && p._id ? p._id : p)).filter((id) => byId.has(id));

  // Prerequisites first (topological order). Courses left over depend on each other and can never be placed.
  const order = [];
  const done = new Set();
  let left = [...courses];
  while (left.length) {
    const ready = left.filter((c) => remainingPre(c).every((id) => done.has(id)));
    if (ready.length === 0) break;
    for (const c of ready) {
      order.push(c);
      done.add(String(c._id));
    }
    left = left.filter((c) => !done.has(String(c._id)));
  }
  if (left.some((c) => c.type !== 'elective')) return false; // a required course in a prerequisite cycle

  const hours = limits.map(() => 0);
  const slotOf = new Map(); // courseId -> slot index
  const electivesTotal = order.filter((c) => c.type === 'elective').length;
  let steps = 0;

  function place(i, electivesChosen, electivesSeen) {
    steps += 1;
    if (steps > MAX_SEARCH_STEPS) throw new Error('search limit');
    if (electivesChosen + (electivesTotal - electivesSeen) < electivesNeeded) return false; // not enough electives left
    if (i === order.length) return electivesChosen >= electivesNeeded;

    const c = order[i];
    const id = String(c._id);
    const isElective = c.type === 'elective';
    const pres = remainingPre(c);

    // A course can go in a slot after all its remaining prerequisites (which must be placed).
    if (pres.every((p) => slotOf.has(p))) {
      const from = pres.reduce((m, p) => Math.max(m, slotOf.get(p) + 1), 0);
      for (const slot of slots) {
        if (slot.index < from || !c.offeringSeasons.includes(slot.season)) continue;
        if (hours[slot.index] + (c.creditHours || 0) > limits[slot.index].limit) continue;
        hours[slot.index] += c.creditHours || 0;
        slotOf.set(id, slot.index);
        const ok = place(i + 1, electivesChosen + (isElective ? 1 : 0), electivesSeen + (isElective ? 1 : 0));
        hours[slot.index] -= c.creditHours || 0;
        slotOf.delete(id);
        if (ok) return true;
      }
    }
    // Only an elective may be left out (another elective can count instead).
    if (isElective) return place(i + 1, electivesChosen, electivesSeen + 1);
    return false;
  }

  try {
    return place(0, 0, 0);
  } catch {
    return null; // too many combinations to decide
  }
}

// Returns a message when an exit exam is NOT allowed for this course, or null when it is.
async function placementProblem(student, course) {
  const data = await loadStudentCourses(student);
  const slots = await getTermSlots();
  const limits = await getSlotLimits(student, slots);
  const terms = slots.map((s) => s.label).join(', ');

  // The course can still be placed together with everything else: repeat it, no exit exam.
  if (canFitAll(data, slots, limits) === true) {
    return `${course.code} can still be placed: all of the student's remaining courses, including ${course.code}, fit in ${terms} (offered seasons, prerequisite order and hour limits). Place it in the graduation plan instead.`;
  }
  // Even without the course the student cannot finish in these terms, so this is not a graduation case:
  // the course can be repeated in a later term.
  if (canFitAll(data, slots, limits, course._id) === false) {
    return `An exit exam is not needed: even without ${course.code}, the student's other remaining courses do not fit in ${terms}, so ${course.code} can still be repeated in a later term before graduation.`;
  }
  return null; // the other courses fit, but not together with this one: no valid placement remaining
}

// What the page shows for each earlier request.
function toView(request) {
  return {
    _id: request._id,
    courseCode: request.courseCode,
    courseName: request.courseName,
    failedGrade: request.failedGrade,
    reason: request.reason,
    status: request.status,
    advisor: request.advisor, // populated: fullName
    decisionNote: request.decisionNote || null,
    decidedAt: request.decidedAt || null,
    createdAt: request.createdAt,
  };
}

async function loadRequests(studentId) {
  return ExitExamRequest.find({ student: studentId })
    .populate('advisor', 'fullName')
    .sort({ createdAt: -1 })
    .lean();
}

// GET /api/exit-exams/student/:studentId/options
// Everything the request page needs: the student, their remaining failed courses, whether an exit exam
// can be requested (and why not), and the earlier requests for this student.
exports.getRequestOptions = async (req, res, next) => {
  try {
    const student = await findMyAdvisingStudent(req.params.studentId, req.user);
    const [failedCourses, requests] = await Promise.all([
      getFailedRemainingCourses(student),
      loadRequests(student._id),
    ]);
    const problem = eligibilityProblem(failedCourses, requests);
    let placement = null;
    if (!problem && failedCourses.length === 1) placement = await placementProblem(student, failedCourses[0]);

    res.json({
      student: {
        _id: student._id,
        fullName: student.fullName,
        studentId: student.studentId,
        major: student.major,
        currentSemester: student.currentSemester,
      },
      failedCourses,
      canRequest: problem === null && placement === null,
      problem: problem ? problem.message : placement,
      requests: requests.map(toView),
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/exit-exams   (req 108)
// body: { studentId, courseId, reason }
exports.createRequest = async (req, res, next) => {
  try {
    const body = req.body || {};
    const student = await findMyAdvisingStudent(body.studentId, req.user);

    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason) {
      throw new HttpError(400, 'Please explain why the course cannot be placed in the next Winter, Spring or Summer term');
    }
    if (!mongoose.isValidObjectId(body.courseId)) throw new HttpError(400, 'Please choose the failed course');

    const [failedCourses, requests] = await Promise.all([
      getFailedRemainingCourses(student),
      loadRequests(student._id),
    ]);

    // The checks come from the server's data, never from what the page sent.
    const problem = eligibilityProblem(failedCourses, requests);
    if (problem) throw new HttpError(problem.status, problem.message);
    const course = failedCourses[0];
    if (String(course._id) !== String(body.courseId)) {
      throw new HttpError(400, `The exit exam can only be requested for the student's failed course ${course.code}`);
    }

    // Req 108: the course must truly be unplaceable in the next Winter, Spring and Summer terms.
    const unplaceable = await placementProblem(student, course);
    if (unplaceable) throw new HttpError(400, unplaceable);

    let request;
    try {
      request = await ExitExamRequest.create({
        student: student._id,
        advisor: req.user._id,
        course: course._id,
        courseCode: course.code,
        courseName: course.name,
        failedGrade: course.failedGrade,
        reason,
      });
    } catch (err) {
      // Two submits at the same time: the unique index lets only one pending request through.
      if (err.code === 11000) {
        throw new HttpError(409, `An exit-exam request for ${course.code} is already pending`);
      }
      throw err;
    }

    eventBus.emit('exit_exam.requested', {
      requestId: request._id,
      studentId: student._id,
      advisorId: req.user._id,
      // Extra fields for the notification text (notificationService EXIT_EXAM_REQUESTED).
      studentName: student.fullName,
      advisorName: req.user.fullName,
      courseCode: course.code,
    });

    const saved = await ExitExamRequest.findById(request._id).populate('advisor', 'fullName').lean();
    res.status(201).json(toView(saved));
  } catch (err) {
    next(err);
  }
};

// GET /api/exit-exams/mine   (req 115)
// The logged-in advising student's own exit-exam requests, newest first: course, the advisor's reason,
// status and the coordinator's response. Only ever req.user's requests (never an id from the URL).
exports.listMyRequests = async (req, res, next) => {
  try {
    const requests = await loadRequests(req.user._id);
    res.json({ requests: requests.map(toView) });
  } catch (err) {
    next(err);
  }
};

// Shared with exitExamDecisions.controller.js: req 109 re-checks the course before approving.
exports.getFailedRemainingCourses = getFailedRemainingCourses;
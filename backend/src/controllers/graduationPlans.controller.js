// Owner: M10 - requirements 103-106: an advisor creates, updates and deletes a graduation plan for one of their
// advising students, and can keep an unfinished plan as a private draft. Submitting is M3 (req 107,
// graduationPlanSubmit.controller.js); viewing and the Coordinator's decision are M4 (graduationPlanReview.controller.js);
// the student's own page (req 114) is here too because it only reads the accepted plan.
// Every placement rule lives in services/graduationPlanValidator.js.
const mongoose = require('mongoose');
const GraduationPlan = require('../models/GraduationPlan');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const v = require('../services/graduationPlanValidator');

const PLAN_POPULATE = [
  { path: 'student', select: 'fullName studentId major currentSemester' },
  { path: 'advisor', select: 'fullName email' },
  { path: 'decidedBy', select: 'fullName' },
  { path: 'history.by', select: 'fullName role' },
];

// ---------------------------------------------------------------------------------------------
// Shared by the three graduation-plan controllers
// ---------------------------------------------------------------------------------------------

// Accepts the database _id or the GUC student number (64-10001). Only the student's own assigned advisor
// can plan for them (the same rule as extra hours and exit exams).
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
    throw new HttpError(403, 'You can only plan for your own advising students');
  }
  return student;
}

// A plan the logged-in advisor created. Anyone else (another advisor, a coordinator) gets 404: a private
// draft must not even show that it exists (req 106).
async function findMyPlan(id, advisor) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid plan id');
  const plan = await GraduationPlan.findById(id);
  if (!plan || !plan.isCreatedBy(advisor._id)) throw new HttpError(404, 'Graduation plan not found');
  return plan;
}

const hoursOf = (term) => (term.courses || []).reduce((sum, c) => sum + (c.creditHours || 0), 0);

// The plan as the pages show it. `plan` is a lean document with PLAN_POPULATE applied.
function toView(plan) {
  const terms = (plan.terms || []).map((t) => ({
    season: t.season,
    academicYear: t.academicYear,
    label: `${t.season} ${t.academicYear}`,
    courses: t.courses || [],
    totalHours: hoursOf(t),
  }));
  return {
    _id: plan._id,
    student: plan.student,
    advisor: plan.advisor,
    status: plan.status,
    // A draft or a plan returned by the Coordinator is private to its advisor (req 106).
    isPrivate: GraduationPlan.PRIVATE_STATUSES.includes(plan.status),
    isEditable: GraduationPlan.EDITABLE_STATUSES.includes(plan.status),
    terms,
    totalHours: terms.reduce((sum, t) => sum + t.totalHours, 0),
    courseCount: terms.reduce((sum, t) => sum + t.courses.length, 0),
    exitExam: plan.exitExam && plan.exitExam.course ? plan.exitExam : null,
    submittedAt: plan.submittedAt || null,
    decisionNote: plan.decisionNote || null,
    decidedBy: plan.decidedBy || null,
    decidedAt: plan.decidedAt || null,
    history: (plan.history || []).map((h) => ({ action: h.action, by: h.by, at: h.at, note: h.note || null })),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };
}

async function loadView(id) {
  return toView(await GraduationPlan.findById(id).populate(PLAN_POPULATE).lean());
}

// What the builder needs: the term slots with their limits, the remaining courses and the exit-exam situation.
async function loadPlanningData(student) {
  const [data, slots] = await Promise.all([v.loadStudentCourses(student), v.getTermSlots()]);
  const limits = await v.getSlotLimits(student, slots);
  return { data, slots, limits };
}

// 400 with the list of broken rules, so the builder can show each one.
function ruleError(res, errors) {
  return res.status(400).json({
    message: errors.length === 1 ? errors[0] : `The plan breaks ${errors.length} rules: ${errors.join('; ')}`,
    errors,
  });
}

// Validates a body ({ terms, exitExamRequestId }) for one student. Returns { terms, exitExam, check } or sends
// the 400 itself and returns null.
async function checkBody(body, student, planning, res) {
  const { data, slots, limits } = planning;
  const assignment = v.parseAssignment(body, slots);

  let exitRequest = null;
  if (body.exitExamRequestId) {
    if (!mongoose.isValidObjectId(body.exitExamRequestId)) throw new HttpError(400, 'Invalid exit-exam request id');
    exitRequest = await v.resolveExitExam(student, data, body.exitExamRequestId);
  }

  const check = v.checkPlan(data, slots, limits, assignment, exitRequest ? exitRequest.course : null);
  if (check.errors.length) {
    ruleError(res, check.errors);
    return null;
  }
  return {
    terms: v.buildTerms(data.remaining, slots, assignment),
    exitExam: exitRequest
      ? { request: exitRequest._id, course: exitRequest.course, courseCode: exitRequest.courseCode, courseName: exitRequest.courseName }
      : undefined,
    check,
  };
}

// ---------------------------------------------------------------------------------------------
// Advisor endpoints
// ---------------------------------------------------------------------------------------------

// GET /api/graduation-plans/student/:studentId/context   (req 103)
// The builder's data: the three term slots with their hour limits, the remaining courses (hours,
// prerequisites, offering seasons), the exit-exam situation and the advisor's own plan for this student.
exports.getContext = async (req, res, next) => {
  try {
    const student = await findMyAdvisingStudent(req.params.studentId, req.user);
    const { data, slots, limits } = await loadPlanningData(student);

    const failedIds = new Set(data.failed.map((c) => v.idOf(c._id)));
    const approvedExit = await v.findApprovedExitExam(student, data.failed);

    // The advisor's own plan (private or not), and whether a plan is already with / accepted by the Coordinator.
    const [mine, locked] = await Promise.all([
      GraduationPlan.find({ student: student._id, advisor: req.user._id }).sort({ updatedAt: -1 }).select('status').lean(),
      GraduationPlan.findOne({ student: student._id, status: { $in: ['submitted', 'accepted'] } }).select('status').lean(),
    ]);
    const editable = mine.find((p) => GraduationPlan.EDITABLE_STATUSES.includes(p.status));
    const existing = editable || mine[0] || null;

    res.json({
      student: {
        _id: student._id,
        fullName: student.fullName,
        studentId: student.studentId,
        major: student.major,
        currentSemester: student.currentSemester,
      },
      slots: slots.map((s) => ({
        index: s.index,
        season: s.season,
        academicYear: s.academicYear,
        label: s.label,
        termCreated: Boolean(s.term),
        standard: limits[s.index].standard,
        extra: limits[s.index].extra,
        limit: limits[s.index].limit,
      })),
      remainingCourses: data.remaining.map((c) => ({
        _id: c._id,
        code: c.code,
        name: c.name,
        type: c.type,
        creditHours: c.creditHours,
        offeringSeasons: c.offeringSeasons,
        recommendedSemester: c.recommendedSemester,
        prerequisites: (c.prerequisites || []).map((p) => ({ _id: p._id, code: p.code, name: p.name })),
        failed: failedIds.has(v.idOf(c._id)),
      })),
      electivesNeeded: data.electivesNeeded,
      exitExam: {
        failedCourse: data.failed.length === 1 ? data.failed[0] : null,
        approvedRequest: approvedExit
          ? { _id: approvedExit._id, courseCode: approvedExit.courseCode, courseName: approvedExit.courseName, decisionNote: approvedExit.decisionNote || null }
          : null,
      },
      plan: existing ? { _id: existing._id, status: existing.status } : null,
      lockedBy: locked ? locked.status : null, // 'submitted' | 'accepted': no new plan can be created
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/graduation-plans   (reqs 103, 106)
// body: { studentId, terms: [{ season, academicYear, courseIds: [..] }], exitExamRequestId? }
// Creates the plan as a private draft. A draft may be incomplete; completeness is checked when it is submitted.
exports.createPlan = async (req, res, next) => {
  try {
    const body = req.body || {};
    const student = await findMyAdvisingStudent(body.studentId, req.user);

    const locked = await GraduationPlan.findOne({ student: student._id, status: { $in: ['submitted', 'accepted'] } })
      .select('status')
      .lean();
    if (locked) throw new HttpError(409, `This student already has a ${locked.status} graduation plan`);
    const mine = await GraduationPlan.findOne({ student: student._id, advisor: req.user._id, status: { $in: GraduationPlan.PRIVATE_STATUSES } })
      .select('_id')
      .lean();
    if (mine) throw new HttpError(409, 'You already have a draft graduation plan for this student; open it instead of creating a new one');

    const planning = await loadPlanningData(student);
    const checked = await checkBody(body, student, planning, res);
    if (!checked) return;

    let plan;
    try {
      plan = await GraduationPlan.create({
        student: student._id,
        advisor: req.user._id,
        status: 'draft',
        terms: checked.terms,
        exitExam: checked.exitExam,
      });
    } catch (err) {
      if (err.code === 11000) throw new HttpError(409, 'You already have a draft graduation plan for this student');
      throw err;
    }
    res.status(201).json({ plan: await loadView(plan._id), incomplete: checked.check.incomplete });
  } catch (err) {
    next(err);
  }
};

// PUT /api/graduation-plans/:id   (req 104)
// Same body as create; replaces the plan's terms. Only the creating advisor, and only while it is a draft
// (a plan returned by the Coordinator counts as a draft). A submitted or accepted plan is read-only.
exports.updatePlan = async (req, res, next) => {
  try {
    const plan = await findMyPlan(req.params.id, req.user);
    if (!plan.isEditable()) {
      throw new HttpError(409, `This plan is ${plan.status} and read-only; only a draft can be updated`);
    }
    const student = await findMyAdvisingStudent(plan.student, req.user);

    const body = req.body || {};
    const planning = await loadPlanningData(student);
    const checked = await checkBody(body, student, planning, res);
    if (!checked) return;

    // Only a plan that is still editable is changed, so an update cannot slip in after a submit.
    const update = { $set: { terms: checked.terms } };
    if (checked.exitExam) update.$set.exitExam = checked.exitExam;
    else update.$unset = { exitExam: '' };
    const updated = await GraduationPlan.findOneAndUpdate(
      { _id: plan._id, status: { $in: GraduationPlan.EDITABLE_STATUSES } },
      update,
      { new: true }
    );
    if (!updated) throw new HttpError(409, 'This plan was submitted in the meantime and is now read-only');

    res.json({ plan: await loadView(plan._id), incomplete: checked.check.incomplete });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/graduation-plans/:id   (req 105)
exports.deletePlan = async (req, res, next) => {
  try {
    const plan = await findMyPlan(req.params.id, req.user);
    if (!plan.isEditable()) {
      throw new HttpError(409, `This plan is ${plan.status} and read-only; only a draft can be deleted`);
    }
    const deleted = await GraduationPlan.findOneAndDelete({ _id: plan._id, status: { $in: GraduationPlan.EDITABLE_STATUSES } });
    if (!deleted) throw new HttpError(409, 'This plan was submitted in the meantime and can no longer be deleted');
    res.json({ message: 'Graduation plan deleted' });
  } catch (err) {
    next(err);
  }
};

// ---------------------------------------------------------------------------------------------
// Student endpoint (req 114)
// ---------------------------------------------------------------------------------------------

// GET /api/graduation-plans/mine
// The advising student's own ACCEPTED plan. Before acceptance the answer is the same as for a student who has no
// plan at all, so a draft, a submitted or a returned plan never shows up.
exports.getMyPlan = async (req, res, next) => {
  try {
    const plan = await GraduationPlan.findOne({ student: req.user._id, status: 'accepted' })
      .populate(PLAN_POPULATE)
      .lean();
    if (!plan) return res.json({ plan: null });

    const view = toView(plan);
    res.json({
      plan: {
        _id: view._id,
        advisor: view.advisor ? { fullName: view.advisor.fullName } : null,
        terms: view.terms,
        totalHours: view.totalHours,
        exitExam: view.exitExam,
        acceptedAt: view.decidedAt,
        coordinatorNote: view.decisionNote,
        decidedBy: view.decidedBy ? { fullName: view.decidedBy.fullName } : null,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getContext: exports.getContext,
  createPlan: exports.createPlan,
  updatePlan: exports.updatePlan,
  deletePlan: exports.deletePlan,
  getMyPlan: exports.getMyPlan,
  // shared with the submit and review controllers
  PLAN_POPULATE,
  findMyAdvisingStudent,
  findMyPlan,
  toView,
  loadView,
  loadPlanningData,
  ruleError,
};

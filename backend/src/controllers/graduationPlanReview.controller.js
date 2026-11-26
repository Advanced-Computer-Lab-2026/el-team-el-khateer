// Owner: M4 - requirements 110-113: view submitted graduation plans and their statuses (110), filter by status,
// advisor and submission date (111), search by student ID or advisor name / GUC email (112), and the Coordinator's
// accept / reject decision with a response note (113).
//
// Visibility (reqs 106, 110): a Coordinator sees every submitted or accepted plan and never a private draft.
// An advisor sees only plans they created - their submitted and accepted plans plus their own private drafts
// (a draft, or a plan the Coordinator returned), clearly marked by isPrivate.
const mongoose = require('mongoose');
const GraduationPlan = require('../models/GraduationPlan');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');
const eventBus = require('../services/eventBus');
const v = require('../services/graduationPlanValidator');
const { PLAN_POPULATE, toView, loadView, loadPlanningData } = require('./graduationPlans.controller');

const COORDINATOR_STATUSES = ['submitted', 'accepted'];
const DECISIONS = ['accepted', 'rejected'];
const MAX_NOTE = 1000;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function parseDay(value, endOfDay) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, 'Dates must look like 2026-12-31');
  const d = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00'}`);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, 'Invalid date');
  return d;
}

// The list row: the plan without the full course lists.
function toRow(plan) {
  const view = toView(plan);
  return {
    _id: view._id,
    student: view.student,
    advisor: view.advisor,
    status: view.status,
    isPrivate: view.isPrivate,
    totalHours: view.totalHours,
    courseCount: view.courseCount,
    exitExam: view.exitExam ? { courseCode: view.exitExam.courseCode } : null,
    submittedAt: view.submittedAt,
    decisionNote: view.decisionNote,
    decidedAt: view.decidedAt,
    updatedAt: view.updatedAt,
  };
}

// GET /api/graduation-plan-review?status=&advisor=&from=&to=&q=
exports.listPlans = async (req, res, next) => {
  try {
    const isCoordinator = req.user.role === 'coordinator';
    const q = req.query;

    // Base visibility.
    const base = isCoordinator ? { status: { $in: COORDINATOR_STATUSES } } : { advisor: req.user._id };
    const filter = { ...base };

    if (q.status) {
      const allowed = isCoordinator ? COORDINATOR_STATUSES : GraduationPlan.STATUSES;
      if (!allowed.includes(q.status)) throw new HttpError(400, `Status must be one of: ${allowed.join(', ')}`);
      filter.status = q.status;
    }

    if (q.advisor) {
      if (!mongoose.isValidObjectId(q.advisor)) throw new HttpError(400, 'Invalid advisor id');
      if (isCoordinator) filter.advisor = q.advisor;
    }

    if (q.from || q.to) {
      filter.submittedAt = {};
      if (q.from) filter.submittedAt.$gte = parseDay(String(q.from), false);
      if (q.to) filter.submittedAt.$lte = parseDay(String(q.to), true);
    }

    // Search: a student ID, or an advisor's name or GUC email.
    const term = typeof q.q === 'string' ? q.q.trim() : '';
    if (term) {
      const rx = new RegExp(escapeRegex(term), 'i');
      const [students, advisors] = await Promise.all([
        User.find({ role: 'student', studentId: rx }).select('_id').lean(),
        User.find({ role: 'advisor', $or: [{ fullName: rx }, { email: rx }] }).select('_id').lean(),
      ]);
      const or = [{ student: { $in: students.map((s) => s._id) } }];
      if (isCoordinator) or.push({ advisor: { $in: advisors.map((a) => a._id) } });
      filter.$or = or;
    }

    const plans = await GraduationPlan.find(filter)
      .populate(PLAN_POPULATE)
      .sort(isCoordinator ? { submittedAt: -1 } : { updatedAt: -1 })
      .lean();

    const [grouped, advisorIds] = await Promise.all([
      GraduationPlan.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      isCoordinator ? GraduationPlan.distinct('advisor', base) : [],
    ]);
    const counts = { all: 0 };
    for (const g of grouped) {
      counts[g._id] = g.count;
      counts.all += g.count;
    }
    const advisors = isCoordinator
      ? await User.find({ _id: { $in: advisorIds } }).select('fullName email').sort({ fullName: 1 }).lean()
      : [];

    res.json({
      statuses: isCoordinator ? COORDINATOR_STATUSES : GraduationPlan.STATUSES,
      counts,
      advisors,
      plans: plans.map(toRow),
    });
  } catch (err) {
    next(err);
  }
};

// Loads a plan the caller may see: the creating advisor sees it in any status, a coordinator only a submitted or
// accepted one. Anything else is a 404, so a private draft never shows that it exists.
async function findVisiblePlan(id, user) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid plan id');
  const plan = await GraduationPlan.findById(id);
  const visible =
    plan &&
    (user.role === 'coordinator' ? COORDINATOR_STATUSES.includes(plan.status) : plan.isCreatedBy(user._id));
  if (!visible) throw new HttpError(404, 'Graduation plan not found');
  return plan;
}

// Re-checks the plan against the current rules (hours per term against the limits, seasons, prerequisites).
async function validatePlan(plan) {
  const student = await User.findById(plan.student);
  const { data, slots, limits } = await loadPlanningData(student);
  const assignment = v.assignmentOfPlan(plan, slots);
  const exitCourse = plan.exitExam && plan.exitExam.course ? plan.exitExam.course : null;
  const check = v.checkPlan(data, slots, limits, assignment, exitCourse);
  return {
    errors: check.errors,
    incomplete: check.incomplete,
    termHours: check.termHours.map((t) => ({
      label: slots[t.index].label,
      hours: t.hours,
      standard: t.standard,
      extra: t.extra,
      limit: t.limit,
    })),
  };
}

// GET /api/graduation-plan-review/:id
exports.getPlan = async (req, res, next) => {
  try {
    const plan = await findVisiblePlan(req.params.id, req.user);
    const view = await loadView(plan._id);
    let validation = null;
    try {
      validation = await validatePlan(plan);
    } catch {
      validation = null; // the limits cannot be worked out (e.g. no current semester); the plan itself still shows
    }
    res.json({ plan: view, validation });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/graduation-plan-review/:id/decision   (req 113)
// body: { decision: 'accepted' | 'rejected', note }
// Acceptance confirms the student can finish within one year. Rejection returns the plan to its advisor as a
// private draft (status 'rejected', still editable and resubmittable) with the note.
exports.decidePlan = async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!DECISIONS.includes(body.decision)) throw new HttpError(400, "Decision must be 'accepted' or 'rejected'");
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note) throw new HttpError(400, 'Please write a response note');
    if (note.length > MAX_NOTE) throw new HttpError(400, `The response note must be at most ${MAX_NOTE} characters`);

    const plan = await findVisiblePlan(req.params.id, req.user);
    if (plan.status !== 'submitted') {
      throw new HttpError(409, `This plan is already ${plan.status}; only a submitted plan can be decided`);
    }

    // Accepting says the student can finish within one year, so the plan must still hold under today's rules.
    if (body.decision === 'accepted') {
      const validation = await validatePlan(plan);
      const problems = [...validation.errors, ...validation.incomplete];
      if (problems.length) {
        throw new HttpError(409, `Cannot accept: the plan no longer holds (${problems.join('; ')}). You can reject it instead.`);
      }
    }

    const decidedAt = new Date();
    const updated = await GraduationPlan.findOneAndUpdate(
      { _id: plan._id, status: 'submitted' },
      {
        $set: { status: body.decision, decisionNote: note, decidedBy: req.user._id, decidedAt },
        $push: { history: { action: body.decision, by: req.user._id, at: decidedAt, note } },
      },
      { new: true }
    );
    if (!updated) throw new HttpError(409, 'This plan was decided by someone else. Reload and try again.');

    // M2's notification listener tells the advisor, and the student when accepted (docs/EVENTS.md).
    const student = await User.findById(plan.student).select('fullName').lean();
    eventBus.emit('graduation_plan.decided', {
      planId: updated._id,
      studentId: updated.student,
      advisorId: updated.advisor,
      decision: body.decision,
      // Extra fields for the notification text (notificationService GRADUATION_PLAN_DECISION).
      studentName: student ? student.fullName : undefined,
      note,
    });

    res.json({ plan: await loadView(updated._id) });
  } catch (err) {
    next(err);
  }
};

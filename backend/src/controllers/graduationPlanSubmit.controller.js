// Owner: M3 - requirement 107: the advisor submits a finalized graduation plan to the Coordinator.
// Allowed only when every remaining course is assigned (or the only unassigned failed course has an approved
// exit-exam request) and every placement rule holds. A submitted plan is read-only until the Coordinator decides.
const GraduationPlan = require('../models/GraduationPlan');
const { HttpError } = require('../middleware/errorHandler');
const eventBus = require('../services/eventBus');
const v = require('../services/graduationPlanValidator');
const { findMyAdvisingStudent, findMyPlan, loadView, loadPlanningData } = require('./graduationPlans.controller');

// POST /api/graduation-plan-submit/:id
exports.submitPlan = async (req, res, next) => {
  try {
    const plan = await findMyPlan(req.params.id, req.user);
    if (!plan.isEditable()) {
      throw new HttpError(409, `This plan is already ${plan.status}; only a draft can be submitted`);
    }
    const student = await findMyAdvisingStudent(plan.student, req.user);

    const other = await GraduationPlan.findOne({ student: student._id, status: { $in: ['submitted', 'accepted'] } })
      .select('status')
      .lean();
    if (other) throw new HttpError(409, `This student already has a ${other.status} graduation plan`);

    const { data, slots, limits } = await loadPlanningData(student);
    const assignment = v.assignmentOfPlan(plan, slots);

    // The exit exam the plan already uses, or - when the only failed course is still unassigned - its approved request.
    let exitRequest = null;
    if (plan.exitExam && plan.exitExam.request) {
      exitRequest = await v.resolveExitExam(student, data, plan.exitExam.request);
    } else if (data.failed.length === 1 && !assignment.has(v.idOf(data.failed[0]._id))) {
      exitRequest = await v.findApprovedExitExam(student, data.failed);
    }

    const check = v.checkPlan(data, slots, limits, assignment, exitRequest ? exitRequest.course : null);
    const problems = [...check.errors, ...check.incomplete];
    if (problems.length) {
      return res.status(400).json({
        message: `The plan cannot be submitted yet: ${problems.join('; ')}`,
        errors: check.errors,
        incomplete: check.incomplete,
      });
    }

    const set = {
      status: 'submitted',
      submittedAt: new Date(),
      terms: v.buildTerms(data.remaining, slots, assignment),
    };
    const update = { $set: set, $push: { history: { action: 'submitted', by: req.user._id, at: set.submittedAt } } };
    if (exitRequest) {
      set.exitExam = {
        request: exitRequest._id,
        course: exitRequest.course,
        courseCode: exitRequest.courseCode,
        courseName: exitRequest.courseName,
      };
    } else {
      update.$unset = { exitExam: '' };
    }

    // Only a plan that is still editable is submitted, so a double click cannot submit it twice.
    const updated = await GraduationPlan.findOneAndUpdate(
      { _id: plan._id, status: { $in: GraduationPlan.EDITABLE_STATUSES } },
      update,
      { new: true }
    );
    if (!updated) throw new HttpError(409, 'This plan was already submitted');

    // M2's notification listener tells the coordinator (docs/EVENTS.md).
    eventBus.emit('graduation_plan.submitted', {
      planId: updated._id,
      studentId: student._id,
      advisorId: req.user._id,
      // Extra fields for the notification text (notificationService GRADUATION_PLAN_SUBMITTED).
      studentName: student.fullName,
      advisorName: req.user.fullName,
    });

    res.json({ plan: await loadView(updated._id) });
  } catch (err) {
    next(err);
  }
};

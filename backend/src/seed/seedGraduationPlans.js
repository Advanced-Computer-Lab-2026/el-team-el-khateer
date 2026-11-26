// Run with: node src/seed/seedGraduationPlans.js   (from /backend), after users, courses, terms and academic history.
// Owner: M10 - graduation plans (reqs 103-114). Gives the demo three plans for three advising students:
//   1. an ACCEPTED plan  (the student sees it on My graduation plan, req 114)
//   2. a SUBMITTED plan  (waiting for the Coordinator, reqs 110-113)
//   3. a private DRAFT   (unfinished, visible only to its advisor, req 106)
// The plans are built with the same rules the app enforces (services/graduationPlanValidator.js), so every
// submitted or accepted plan is complete and valid.
// Safe to re-run: only students that have no graduation plan yet get one, and nothing else is touched.
// The students are picked in a fixed order (by student ID) from those whose remaining courses fit in a plan,
// so a second run picks the same students and skips them.
require('dotenv').config();
const mongoose = require('mongoose');

const User = require('../models/User');
const GraduationPlan = require('../models/GraduationPlan');
const v = require('../services/graduationPlanValidator');

// Builds a complete plan: places each required course (and the electives still needed) in the earliest slot
// that is offered in its season, fits the hours and comes after its prerequisites. Returns null when it does not fit.
function autoPlace({ remaining, electivesNeeded }, slots, limits, { onlyFirst } = {}) {
  const byId = new Map(remaining.map((c) => [v.idOf(c._id), c]));
  const remainingPre = (c) => (c.prerequisites || []).map((p) => v.idOf(p)).filter((id) => byId.has(id));

  const required = remaining.filter((c) => c.type !== 'elective');
  const electives = remaining
    .filter((c) => c.type === 'elective' && remainingPre(c).every((id) => byId.get(id).type !== 'elective'))
    .sort((a, b) => a.code.localeCompare(b.code))
    .slice(0, electivesNeeded);
  const wanted = [...required, ...electives];

  const assignment = new Map();
  const hours = limits.map(() => 0);
  let pending = wanted;
  while (pending.length) {
    const ready = pending.filter((c) => remainingPre(c).every((id) => assignment.has(id) || !wanted.some((w) => v.idOf(w._id) === id)));
    if (ready.length === 0) return null;
    for (const c of ready.sort((a, b) => (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99) || a.code.localeCompare(b.code))) {
      const from = Math.max(0, ...remainingPre(c).filter((id) => assignment.has(id)).map((id) => assignment.get(id) + 1));
      const slot = slots.find((s) => s.index >= from && c.offeringSeasons.includes(s.season) && hours[s.index] + c.creditHours <= limits[s.index].limit);
      if (!slot) return null;
      assignment.set(v.idOf(c._id), slot.index);
      hours[slot.index] += c.creditHours;
    }
    pending = pending.filter((c) => !assignment.has(v.idOf(c._id)));
  }

  if (onlyFirst) {
    // An unfinished draft: keep only the first few placed courses.
    const keep = [...assignment].slice(0, onlyFirst);
    return new Map(keep);
  }
  return assignment;
}

async function seedGraduationPlans() {
  await mongoose.connect(process.env.MONGO_URI);

  const coordinator = await User.findOne({ role: 'coordinator' });
  if (!coordinator) throw new Error('No coordinator found. Run the users seed first.');

  const students = await User.find({ role: 'student', studentType: 'advising', isActive: true, advisor: { $exists: true } }).sort({ studentId: 1 });
  const slots = await v.getTermSlots();

  const roles = ['accepted', 'submitted', 'draft'];
  const picked = [];
  for (const student of students) {
    if (picked.length === roles.length) break;
    if (!Number.isFinite(student.currentSemester)) continue;
    const data = await v.loadStudentCourses(student);
    if (data.remaining.length === 0) continue;
    const limits = await v.getSlotLimits(student, slots);
    const assignment = autoPlace(data, slots, limits, picked.length === 2 ? { onlyFirst: 3 } : {});
    if (!assignment || assignment.size === 0) continue;
    const check = v.checkPlan(data, slots, limits, assignment);
    if (check.errors.length) continue;
    if (picked.length < 2 && check.incomplete.length) continue;
    picked.push({ student, data, assignment, role: roles[picked.length] });
  }

  for (const { student, data, assignment, role } of picked) {
    if (await GraduationPlan.exists({ student: student._id })) {
      console.log(`Skipped ${student.studentId}: already has a graduation plan.`);
      continue;
    }
    const plan = new GraduationPlan({
      student: student._id,
      advisor: student.advisor,
      status: role === 'draft' ? 'draft' : role,
      terms: v.buildTerms(data.remaining, slots, assignment),
    });
    if (role !== 'draft') {
      const submittedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      plan.submittedAt = submittedAt;
      plan.history.push({ action: 'submitted', by: student.advisor, at: submittedAt });
    }
    if (role === 'accepted') {
      plan.decidedBy = coordinator._id;
      plan.decidedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
      plan.decisionNote = 'Approved: the student can finish within one year.';
      plan.history.push({ action: 'accepted', by: coordinator._id, at: plan.decidedAt, note: plan.decisionNote });
    }
    await plan.save();
    console.log(`Seeded a ${role} graduation plan for ${student.fullName} (${student.studentId}), ${assignment.size} courses.`);
  }

  if (picked.length === 0) console.log('No advising student has a remaining-course list that fits a graduation plan; nothing seeded.');
  await mongoose.disconnect();
}

seedGraduationPlans().catch((err) => {
  console.error(err);
  process.exit(1);
});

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
function autoPlace({ remaining, electivesNeeded }, slots, limits, { draft } = {}) {
  const byId = new Map(remaining.map((c) => [v.idOf(c._id), c]));
  const remainingPre = (c) => (c.prerequisites || []).map((p) => v.idOf(p)).filter((id) => byId.has(id));
  const byOrder = (a, b) => (a.recommendedSemester ?? 99) - (b.recommendedSemester ?? 99) || a.code.localeCompare(b.code);

  const assignment = new Map();
  const hours = limits.map(() => 0);
  // An unfinished draft keeps the first few courses that could be placed, even when the rest does not fit.
  const fail = () => (draft ? new Map([...assignment].slice(0, 3)) : null);

  // The earliest slot that is offered in the course's season, fits the hours and follows its prerequisites.
  function tryPlace(c) {
    const from = Math.max(0, ...remainingPre(c).filter((id) => assignment.has(id)).map((id) => assignment.get(id) + 1));
    const slot = slots.find((s) => s.index >= from && c.offeringSeasons.includes(s.season) && hours[s.index] + c.creditHours <= limits[s.index].limit);
    if (!slot) return false;
    assignment.set(v.idOf(c._id), slot.index);
    hours[slot.index] += c.creditHours;
    return true;
  }

  // Required courses, a course only after the prerequisites that are also required.
  let pending = remaining.filter((c) => c.type !== 'elective');
  while (pending.length) {
    const ready = pending.filter((c) => remainingPre(c).every((id) => assignment.has(id) || !pending.some((p) => v.idOf(p._id) === id)));
    if (ready.length === 0) return fail();
    for (const c of ready.sort(byOrder)) if (!tryPlace(c)) return fail();
    pending = pending.filter((c) => !assignment.has(v.idOf(c._id)));
  }

  // The electives still needed: the first ones (by code) that still fit.
  let chosen = 0;
  const electives = remaining
    .filter((c) => c.type === 'elective' && remainingPre(c).every((id) => byId.get(id).type !== 'elective'))
    .sort((a, b) => a.code.localeCompare(b.code));
  for (const c of electives) {
    if (chosen === electivesNeeded) break;
    if (tryPlace(c)) chosen += 1;
  }
  if (chosen < electivesNeeded) return fail();

  return draft ? new Map([...assignment].slice(0, 3)) : assignment;
}
async function seedGraduationPlans() {
  await mongoose.connect(process.env.MONGO_URI);

  const coordinator = await User.findOne({ role: 'coordinator' });
  if (!coordinator) throw new Error('No coordinator found. Run the users seed first.');

  const students = await User.find({ role: 'student', studentType: 'advising', isActive: true, advisor: { $exists: true } }).sort({ studentId: 1 });
  const slots = await v.getTermSlots();

  // Two complete plans (accepted, submitted), then an unfinished draft for another student.
  const roles = ['accepted', 'submitted', 'draft'];
  const picked = [];
  for (const student of students) {
    if (picked.length === roles.length) break;
    if (!Number.isFinite(student.currentSemester)) continue;
    const role = roles[picked.length];
    if (picked.some((p) => String(p.student._id) === String(student._id))) continue;
    const data = await v.loadStudentCourses(student);
    if (data.remaining.length === 0) continue;
    const limits = await v.getSlotLimits(student, slots);
    const assignment = autoPlace(data, slots, limits, { draft: role === 'draft' });
    if (!assignment || assignment.size === 0) continue;
    const check = v.checkPlan(data, slots, limits, assignment);
    if (check.errors.length) continue;
    if (role !== 'draft' && check.incomplete.length) continue;
    picked.push({ student, data, assignment, role });
  }
  // The draft may belong to a student earlier in the list than the two complete plans.
  if (picked.length === 2) {
    for (const student of students) {
      if (picked.some((p) => String(p.student._id) === String(student._id))) continue;
      if (!Number.isFinite(student.currentSemester)) continue;
      const data = await v.loadStudentCourses(student);
      const limits = await v.getSlotLimits(student, slots);
      const assignment = autoPlace(data, slots, limits, { draft: true });
      if (!assignment || assignment.size === 0) continue;
      if (v.checkPlan(data, slots, limits, assignment).errors.length) continue;
      picked.push({ student, data, assignment, role: 'draft' });
      break;
    }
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




// Runs as the LAST step of npm run seed:all.  Alone: node src/seed/seedOfficeHours.js   (from /backend)
// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings - demo data.
//
// Gives every role something real to show in the demo:
//   - Meriam: a held meeting with a summary (Ahmed), a meeting that NEEDS AN OUTCOME (Rana, yesterday),
//     open slots for Omar to book live, and a student cancellation in the history
//   - Hadwa: one held meeting (Sara) and one NO-SHOW (Hana) -> 50% attendance, shown in red
//   - Karim: one held meeting (Youssef) and an UPCOMING booked meeting (Karim Fathy)
//   - Noha: a meeting she cancelled (Mariam Samir) and open slots
//   - Nada: nothing on purpose -> the overview shows an advisor who offers no office hours
//
// Add-only: it never changes or deletes users, schedules or any other seed's data.
// Safe to re-run: it deletes ONLY the slots it created itself last time (demo: true) and creates them
// again, with dates relative to today, so the demo always has "past" and "upcoming" meetings.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const AdvisingSlot = require('../models/AdvisingSlot');

const MEET_LINK = 'https://meet.google.com/guc-advising';
const MINUTES = 20;

// A date `days` from today at "hh:mm" (server time). Fridays are the GUC weekend, so they move by one day.
function at(days, hhmm) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  if (d.getDay() === 5) d.setDate(d.getDate() + (days >= 0 ? 1 : -1));
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}
const plus = (date, minutes) => new Date(date.getTime() + minutes * 60000);

// Open slots: published by an advisor, nobody booked them (yet)
const OPEN = [
  { advisor: 'meriam.khalifa@guc.edu.eg', days: 1, times: ['10:00', '10:20', '10:40'], location: 'C7.201' },
  { advisor: 'meriam.khalifa@guc.edu.eg', days: 3, times: ['12:00', '12:20'], mode: 'online', location: MEET_LINK },
  { advisor: 'hadwa.hassan@guc.edu.eg', days: 2, times: ['09:00', '09:20'], location: 'C3.110' },
  { advisor: 'karim.abdel-aziz@guc.edu.eg', days: 2, times: ['13:20'], mode: 'online', location: MEET_LINK },
  { advisor: 'noha.hamid@guc.edu.eg', days: 4, times: ['12:00', '12:20'], location: 'C3.105' },
];

// Meetings with a student. The advisor is always the student's CURRENT advisor (same rule as booking).
const MEETINGS = [
  {
    student: '64-10006', // Ahmed Tarek -> Meriam
    days: -15, time: '10:00', location: 'C7.201', status: 'attended', topic: 'extra_hours',
    note: 'I want to take extra hours next semester',
    privateNotes: 'Strong grades this term, so extra hours are reasonable. Remind him to choose how to pay.',
    summary:
      'We agreed you can take 3 extra hours next semester. I will submit the request this week; once it is approved, choose to pay now or with your next installment.',
  },
  {
    student: '64-10011', // Rana Mahmoud (exit-exam demo) -> Meriam; happened yesterday, not recorded yet
    days: -1, time: '11:00', location: 'C7.201', status: 'booked', topic: 'graduation_plan',
    note: 'Can I still graduate on time with MATH 203?',
  },
  {
    student: '64-10002', // Sara Mostafa -> Hadwa
    days: -10, time: '09:00', location: 'C3.110', status: 'attended', topic: 'schedule_review',
    note: 'My draft schedule has two lab clashes',
    privateNotes: 'Clashes solved by moving both labs to group 5.',
    summary: 'We moved your two labs to group 5, so there are no clashes now. Please check your draft and confirm it before the advising deadline.',
  },
  {
    student: '64-10007', // Hana Ibrahim -> Hadwa; did not come
    days: -6, time: '09:30', location: 'C3.110', status: 'no_show', topic: 'probation',
    note: 'I am worried about my GPA',
    privateNotes: 'Did not come and did not cancel. Email her and copy the coordinator if she misses the next one.',
  },
  {
    student: '64-10003', // Youssef Adel -> Karim
    days: -8, time: '13:00', mode: 'online', location: MEET_LINK, status: 'attended', topic: 'graduation_plan',
    note: 'I want to check if I can graduate in 3 semesters',
    privateNotes: 'Plan is realistic. Follow up after the plan is submitted.',
    summary: 'Your graduation plan fits in 3 semesters. Submit it from the Graduation plan page and I will review it within the week.',
  },
  {
    student: '64-10008', // Karim Fathy -> Karim; booked, coming up
    days: 2, time: '13:00', mode: 'online', location: MEET_LINK, status: 'booked', topic: 'other',
    note: 'Questions about choosing my bachelor thesis topic',
  },
  {
    student: '64-10005', // Mariam Samir -> Noha; Noha cancelled it
    days: -3, time: '12:00', location: 'C3.105', status: 'cancelled', topic: 'schedule_review',
    cancelReason: 'A faculty meeting was moved to this time',
  },
];

// A student who booked an open slot and cancelled it (shows in the overview's "cancelled by students")
const STUDENT_CANCELLATIONS = [
  { advisor: 'meriam.khalifa@guc.edu.eg', days: 1, time: '10:20', student: '64-10006', reason: 'Lab at the same time' },
];

async function seedOfficeHours() {
  await mongoose.connect(process.env.MONGO_URI);

  // 1. Remove only this seed's own slots from a previous run (manual test data is never touched)
  const removed = await AdvisingSlot.deleteMany({ demo: true });

  // 2. Look up the people by email / student ID (they come from npm run seed:all)
  const advisors = new Map(
    (await User.find({ role: 'advisor' }).select('email')).map((a) => [a.email, a._id])
  );
  const students = new Map(
    (await User.find({ role: 'student', studentType: 'advising' }).select('studentId advisor isActive')).map((s) => [s.studentId, s])
  );

  const docs = [];
  const skipped = [];

  // 3. Open slots
  for (const block of OPEN) {
    const advisorId = advisors.get(block.advisor);
    if (!advisorId) {
      skipped.push(`open slots of ${block.advisor} (advisor not found)`);
      continue;
    }
    for (const time of block.times) {
      const startsAt = at(block.days, time);
      docs.push({
        demo: true, advisor: advisorId, startsAt, endsAt: plus(startsAt, MINUTES),
        mode: block.mode || 'in_person', location: block.location, status: 'open',
      });
    }
  }

  // 4. Meetings with students
  for (const m of MEETINGS) {
    const student = students.get(m.student);
    if (!student || !student.advisor || student.isActive === false) {
      skipped.push(`${m.student} (student missing, inactive or without an advisor)`);
      continue;
    }
    const startsAt = at(m.days, m.time);
    const endsAt = plus(startsAt, MINUTES);
    const doc = {
      demo: true, advisor: student.advisor, startsAt, endsAt,
      mode: m.mode || 'in_person', location: m.location, status: m.status,
      student: student._id, topic: m.topic, studentNote: m.note,
      bookedAt: plus(startsAt, -3 * 24 * 60), // booked three days before
    };
    if (m.status === 'attended' || m.status === 'no_show') {
      doc.outcomeAt = endsAt;
      if (m.privateNotes) doc.privateNotes = m.privateNotes;
      if (m.summary) doc.studentSummary = m.summary;
    }
    if (m.status === 'cancelled') {
      doc.cancelledBy = student.advisor;
      doc.cancelledAt = plus(startsAt, -24 * 60); // a day before
      doc.cancelReason = m.cancelReason;
    }
    docs.push(doc);
  }

  // 5. Student cancellations: attach them to the matching open slot
  for (const c of STUDENT_CANCELLATIONS) {
    const slot = docs.find((d) => d.status === 'open' && String(d.advisor) === String(advisors.get(c.advisor)) && d.startsAt.getTime() === at(c.days, c.time).getTime());
    const student = students.get(c.student);
    if (slot && student) slot.cancellations = [{ student: student._id, cancelledAt: plus(slot.startsAt, -2 * 24 * 60), reason: c.reason }];
  }

  // insertMany runs the model's validation (end after start, booked meetings have a student, ...)
  const created = await AdvisingSlot.insertMany(docs);

  const count = (status) => created.filter((s) => s.status === status).length;
  console.log(`Removed ${removed.deletedCount} old demo slot(s). Created ${created.length} demo office-hour slots:`);
  console.log(`  ${count('open')} open, ${count('booked')} booked, ${count('attended')} attended, ${count('no_show')} no-show, ${count('cancelled')} cancelled.`);
  console.log('  Live demo: Omar (64-10001) books with Meriam; Meriam records the outcome of Rana\'s meeting from yesterday.');
  if (skipped.length > 0) console.log(`  Skipped: ${skipped.join('; ')}`);
}

seedOfficeHours()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

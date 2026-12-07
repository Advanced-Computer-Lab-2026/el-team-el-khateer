// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// Coordinator side: an advising overview for the current term.
//   - per advisor: slots offered, meetings held, no-shows, cancellations, students met
//   - every advising student who has NOT met an advisor this term (the follow-up list)
const AdvisingSlot = require('../models/AdvisingSlot');
const User = require('../models/User');
const { getCurrentTerm } = require('../services/termService');

const DAY = 24 * 60 * 60 * 1000;
const FALLBACK_DAYS = 120; // used only if no academic term exists yet

// The period the overview covers: the current term, or the last/next 4 months if there is no term.
async function getPeriod(now) {
  const term = await getCurrentTerm(now);
  if (term) {
    return { label: `${term.season} ${term.academicYear}`, from: term.termStart, to: term.termEnd };
  }
  return {
    label: 'Last 4 months',
    from: new Date(now.getTime() - FALLBACK_DAYS * DAY),
    to: new Date(now.getTime() + FALLBACK_DAYS * DAY),
  };
}

// 1 when the condition is true, otherwise 0 (to count with $sum inside $group)
const countIf = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });

// GET /api/advisors/office-hours/overview   (Coordinator)
async function getAdvisingOverview(req, res, next) {
  try {
    const now = new Date();
    const period = await getPeriod(now);

    // ---- 1. Meeting numbers per advisor, counted by MongoDB in one query ----
    const stats = await AdvisingSlot.aggregate([
      { $match: { startsAt: { $gte: period.from, $lte: period.to } } },
      {
        $group: {
          _id: '$advisor',
          slotsOffered: countIf({ $ne: ['$status', 'cancelled'] }),
          attended: countIf({ $eq: ['$status', 'attended'] }),
          noShows: countIf({ $eq: ['$status', 'no_show'] }),
          upcoming: countIf({ $and: [{ $eq: ['$status', 'booked'] }, { $gte: ['$startsAt', now] }] }),
          awaitingOutcome: countIf({ $and: [{ $eq: ['$status', 'booked'] }, { $lt: ['$startsAt', now] }] }),
          // An advisor-cancelled slot keeps its student, so "cancelled + has a student" = a booked meeting the advisor cancelled
          cancelledByAdvisor: countIf({ $and: [{ $eq: ['$status', 'cancelled'] }, { $ne: ['$student', null] }] }),
          cancelledByStudents: { $sum: { $size: { $ifNull: ['$cancellations', []] } } },
        },
      },
    ]);
    const statsByAdvisor = new Map(stats.map((s) => [String(s._id), s]));

    // ---- 2. Which students met an advisor this term, and who has a meeting coming up ----
    const [metIds, upcomingIds] = await Promise.all([
      AdvisingSlot.distinct('student', { status: 'attended', startsAt: { $gte: period.from, $lte: period.to } }),
      AdvisingSlot.distinct('student', { status: 'booked', startsAt: { $gte: now } }),
    ]);
    const met = new Set(metIds.map(String));
    const hasUpcoming = new Set(upcomingIds.map(String));

    // ---- 3. Active advising students and their current advisor ----
    const students = await User.find({ role: 'student', studentType: 'advising', isActive: true })
      .select('fullName studentId advisor')
      .populate('advisor', 'fullName')
      .sort({ studentId: 1 })
      .lean();

    // ---- 4. Advisors: everyone in the advising system, plus removed ones who still have meetings this term ----
    const advisors = await User.find({
      role: 'advisor',
      $or: [{ isInAdvisingSystem: { $ne: false } }, { _id: { $in: stats.map((s) => s._id) } }],
    })
      .select('fullName email isActive isInAdvisingSystem')
      .sort({ fullName: 1 })
      .lean();

    const empty = { slotsOffered: 0, attended: 0, noShows: 0, upcoming: 0, awaitingOutcome: 0, cancelledByAdvisor: 0, cancelledByStudents: 0 };

    const advisorRows = advisors.map((a) => {
      const s = statsByAdvisor.get(String(a._id)) || empty;
      const myStudents = students.filter((st) => st.advisor && String(st.advisor._id) === String(a._id));
      const decided = s.attended + s.noShows;
      return {
        advisor: {
          fullName: a.fullName,
          email: a.email,
          isActive: a.isActive !== false,
          isInAdvisingSystem: a.isInAdvisingSystem !== false,
        },
        assignedStudents: myStudents.length,
        studentsMet: myStudents.filter((st) => met.has(String(st._id))).length,
        slotsOffered: s.slotsOffered,
        attended: s.attended,
        noShows: s.noShows,
        upcoming: s.upcoming,
        awaitingOutcome: s.awaitingOutcome,
        cancelledByAdvisor: s.cancelledByAdvisor,
        cancelledByStudents: s.cancelledByStudents,
        attendanceRate: decided > 0 ? Math.round((s.attended / decided) * 100) : null, // % of finished meetings attended
      };
    });

    // ---- 5. The follow-up list: students with no attended meeting this term ----
    const studentsNotMet = students
      .filter((st) => !met.has(String(st._id)))
      .map((st) => ({
        fullName: st.fullName,
        studentId: st.studentId,
        advisor: st.advisor ? st.advisor.fullName : null, // null = no advisor assigned
        hasUpcomingMeeting: hasUpcoming.has(String(st._id)),
      }));

    const sum = (field) => advisorRows.reduce((total, row) => total + row[field], 0);

    res.json({
      period,
      totals: {
        advisingStudents: students.length,
        studentsMet: students.length - studentsNotMet.length,
        studentsNotMet: studentsNotMet.length,
        meetingsHeld: sum('attended'),
        noShows: sum('noShows'),
        upcoming: sum('upcoming'),
      },
      advisors: advisorRows,
      studentsNotMet,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getAdvisingOverview };

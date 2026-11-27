// Req 102 - take back what a cancelled extra-hours request added to the student's schedule.
// The request's hours no longer count (it is cancelled), so while an UNPROCESSED draft is over its limit
// (standard allowance + the extra hours that are still active) the courses that were requested for these
// extra hours are removed from it, the last added first, and their seats are released.
// Mandatory courses, courses that were not requested, and processed schedules are never touched.
const AdvisingSchedule = require('../models/AdvisingSchedule');
const Course = require('../models/Course');
const User = require('../models/User');
const { getAllowance } = require('./creditHours');
const { getActiveExtraHours } = require('./mandatoryCourses');
const { releaseSeat } = require('./slotCapacity');

// request: lean ExtraHoursRequest (student, term, courses[].course). Returns the number of courses removed.
async function revokeScheduleAdditions(request) {
  const student = await User.findById(request.student).lean();
  if (!student || !Number.isFinite(student.currentSemester)) return 0;
  const requested = new Set(request.courses.map((c) => String(c.course)));
  const limit = getAllowance(student).allowed + (await getActiveExtraHours(request.student, request.term));

  const schedules = await AdvisingSchedule.find({
    student: request.student,
    term: request.term,
    status: { $ne: 'processed' },
  });

  let removed = 0;
  for (const schedule of schedules) {
    const courses = await Course.find({ _id: { $in: schedule.courses.map((e) => e.course) } })
      .select('creditHours')
      .lean();
    const hours = new Map(courses.map((c) => [String(c._id), c.creditHours || 0]));
    let total = schedule.courses.reduce((sum, e) => sum + (hours.get(String(e.course)) || 0), 0);

    const removable = schedule.courses.filter((e) => !e.mandatory && requested.has(String(e.course))).reverse();
    for (const entry of removable) {
      if (total <= limit) break;
      const before = await AdvisingSchedule.findOneAndUpdate(
        { _id: schedule._id, status: { $ne: 'processed' }, 'courses.course': entry.course },
        { $pull: { courses: { course: entry.course } }, $inc: { version: 1 } },
        { new: false }
      );
      if (!before) continue;
      for (const slot of entry.slots || []) await releaseSeat(entry.offering, slot.slotId);
      total -= hours.get(String(entry.course)) || 0;
      removed += 1;
    }
  }
  return removed;
}

module.exports = { revokeScheduleAdditions };

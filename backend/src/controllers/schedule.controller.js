// Owner: M9 | Requirements 31-34, 49: view, download and print student schedules
const PDFDocument = require('pdfkit');
const StudentSchedule = require('../models/StudentSchedule');
const AdvisingSchedule = require('../models/AdvisingSchedule');
const StandardGroup = require('../models/StandardGroup');
const Term = require('../models/Term');
const User = require('../models/User');
const { HttpError } = require('../middleware/errorHandler');

// GUC week (Friday is always off, so it is not shown) and the 5 fixed time slots of a day
const { DAYS, TIME_SLOTS } = StudentSchedule;
// Staff roles that may open another student's schedule
const STAFF_ROLES = ['advisor', 'coordinator', 'administrator'];
const STATUS_LABELS = {
  draft: 'Draft',
  ready_for_review: 'Ready for Student Review',
  processed: 'Processed',
};

// An advising student's schedule is the Advising Schedule (the only schedule record they have, from draft to
// processed). It is given the same shape as a StandardSchedule (StudentSchedule) so the view, registered courses
// and PDF work unchanged.
async function loadAdvisingSchedule(studentId) {
  const schedule = await AdvisingSchedule.findOne({ student: studentId })
    .sort({ createdAt: -1 })
    .populate('courses.course', 'code name creditHours')
    .populate('term', 'season academicYear')
    .lean();
  if (!schedule) return null;

  return {
    _id: schedule._id,
    student: schedule.student,
    studentType: 'advising',
    status: schedule.status,
    term: schedule.term ? `${schedule.term.season} ${schedule.term.academicYear}` : '',
    entries: (schedule.courses || []).map((c) => ({
      course: c.course,
      slots: (c.slots || []).map((slot) => ({
        type: slot.type,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.location || '',
      })),
    })),
  };
}

/**
 * Finds the most recent schedule of a student and populates course entries.
 * Advising students: their Advising Schedule. Normal students: their Standard Schedule (StudentSchedule).
 * `student` is the User document (its studentType decides which model is read).
 */
async function loadSchedule(student) {
  if (student.studentType === 'advising') return loadAdvisingSchedule(student._id);

  const schedule = await StudentSchedule.findOne({ student: student._id })
    .sort({ createdAt: -1 })
    .populate('entries.course', 'code name creditHours')
    .populate('group', 'studyGroup')
    .lean();

  return schedule || null;
}

/**
 * Determines if a viewer is authorized to see a specific schedule.
 */
function canView(viewer, schedule) {
  if (!schedule || !viewer) return false;

  const { role } = viewer;
  const { student, studentType, status } = schedule;

  if (role === 'student') {
    // Must be the owner of the schedule
    if (viewer._id.toString() !== student.toString()) return false;

    if (studentType === 'normal') {
      // Normal students see their schedule only when processed
      return status === 'processed';
    }
    if (studentType === 'advising') {
      // Advising students see their schedule when it is ready for review or processed (no drafts)
      return ['ready_for_review', 'processed'].includes(status);
    }
    return false;
  }

  if (role === 'advisor') {
    // Advisors see advising schedules regardless of status
    return studentType === 'advising';
  }

  if (role === 'coordinator' || role === 'administrator') {
    // Coordinators and admins see every schedule, normal or advising, regardless of status
    return true;
  }

  return false;
}

// The logged-in student's own schedule. Hidden schedules (drafts, unprocessed) look
// the same as a missing one so the student can't tell a draft exists.
async function getOwnSchedule(viewer) {
  if (viewer.role !== 'student') throw new HttpError(403, 'Only students have their own schedule');

  const schedule = await loadSchedule(viewer);
  if (!schedule || !canView(viewer, schedule)) {
    throw new HttpError(404, 'Your schedule is not available yet.');
  }
  return { student: viewer, schedule };
}

// Another student's schedule, opened by staff using the student ID (e.g. 64-12345)
async function getStudentSchedule(viewer, studentId) {
  if (!STAFF_ROLES.includes(viewer.role)) throw new HttpError(403, 'You are not allowed to do this');

  const student = await User.findOne({ role: 'student', studentId });
  if (!student) throw new HttpError(404, 'No student found with this student ID');

  const schedule = await loadSchedule(student);
  if (!schedule) throw new HttpError(404, 'This student has no schedule yet');
  if (!canView(viewer, schedule)) throw new HttpError(403, 'You are not allowed to view this schedule');

  return { student, schedule };
}

// With a studentId: staff viewing a student. Without: a student viewing their own.
function resolveSchedule(viewer, studentId) {
  return studentId ? getStudentSchedule(viewer, studentId) : getOwnSchedule(viewer);
}

// Groups every slot by day so the frontend can draw a weekly calendar.
// Days without classes are kept with isDayOff = true.
function buildWeek(schedule) {
  const byDay = Object.fromEntries(DAYS.map((day) => [day, []]));

  for (const entry of schedule.entries || []) {
    const course = entry.course || {};
    for (const slot of entry.slots || []) {
      if (!byDay[slot.day]) continue;
      byDay[slot.day].push({
        courseCode: course.code || 'Unknown course',
        courseName: course.name || '',
        type: slot.type,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.location || '',
      });
    }
  }

  return DAYS.map((day) => {
    const sessions = byDay[day].sort((a, b) => a.startTime.localeCompare(b.startTime));
    return { day, isDayOff: sessions.length === 0, sessions };
  });
}

// The schedule data sent to the frontend (and used to draw the PDF)
function scheduleResponse(student, schedule) {
  const isAdvising = schedule.studentType === 'advising';
  return {
    student: {
      fullName: student.fullName,
      studentId: student.studentId,
      major: student.major,
      currentSemester: student.currentSemester,
      studentType: schedule.studentType,
    },
    term: schedule.term,
    studentType: schedule.studentType,
    // Normal students' study group, e.g. '1-A'
    group: schedule.group?.studyGroup || null,
    // Only advising schedules show a status (normal schedules are always processed)
    status: isAdvising ? schedule.status : null,
    statusLabel: isAdvising ? STATUS_LABELS[schedule.status] : null,
    timeSlots: TIME_SLOTS,
    days: buildWeek(schedule),
  };
}

// ---------- Swappable group schedules ----------

// Sorted course ids of a schedule or group, joined so two can be compared as strings
function courseKey(schedule) {
  return (schedule.entries || [])
    .map((e) => String(e.course?._id || e.course))
    .sort()
    .join(',');
}

// The Term document of a schedule's term name, e.g. 'Winter 2026-2027'
function findTermByName(name) {
  const [season, academicYear] = String(name).split(' ');
  return Term.findOne({ season, academicYear }).lean();
}

// The published standard groups of a major + semester in a term, with their timetables.
// A group entry only stores the chosen slot ids of its offering, so the slots are looked up
// in the offering and given the same shape as a StudentSchedule entry.
async function loadGroupSchedules({ term, major, semester }) {
  const termDoc = await findTermByName(term);
  if (!termDoc) return [];

  const groups = await StandardGroup.find({ term: termDoc._id, major, semester, status: 'published' })
    .populate('entries.course', 'code name creditHours')
    .populate('entries.offering', 'slots')
    .lean();

  return groups.map((group) => ({
    ...group,
    entries: group.entries.map((entry) => {
      const offeringSlots = entry.offering?.slots || [];
      const slots = (entry.slotIds || [])
        .map((id) => offeringSlots.find((s) => String(s._id) === String(id)))
        .filter(Boolean)
        .map((s) => ({ type: s.type, day: s.day, startTime: s.startTime, endTime: s.endTime, location: s.room }));
      return { course: entry.course, slots };
    }),
  }));
}

// Groups a normal student could swap to: same term, major and semester, a different group,
// and exactly the same set of courses as the student's current schedule.
async function getSwappableGroups(viewer) {
  if (viewer.role !== 'student' || viewer.studentType !== 'normal') {
    throw new HttpError(403, 'Only normal students can view swappable group schedules');
  }

  const { schedule } = await getOwnSchedule(viewer);
  const myCourses = courseKey(schedule);

  const groups = await loadGroupSchedules({
    term: schedule.term,
    major: viewer.major,
    semester: viewer.currentSemester,
  });

  const myGroupId = String(schedule.group?._id || schedule.group);
  const eligible = groups
    .filter((g) => String(g._id) !== myGroupId && courseKey(g) === myCourses)
    .map((g) => ({ groupId: g._id, groupNumber: g.studyGroup, days: buildWeek(g) }))
    .sort((a, b) => String(a.groupNumber).localeCompare(String(b.groupNumber), undefined, { numeric: true }));

  return {
    term: schedule.term,
    myGroup: schedule.group?.studyGroup || null,
    mySchedule: buildWeek(schedule), // the student's complete current schedule (req 35, read-only)
    timeSlots: TIME_SLOTS,
    groups: eligible,
  };
}

// ---------- Registered courses ----------

// Order the sections appear in the course popup
const SECTION_TYPES = [
  { type: 'lecture', label: 'Lecture' },
  { type: 'lab', label: 'Lab' },
  { type: 'tutorial', label: 'Tutorial' },
];

// One item per course in the schedule, with its credit hours and only the
// lecture/lab/tutorial sections that course actually has.
function buildRegisteredCourses(schedule) {
  const courses = [];

  for (const entry of schedule.entries || []) {
    // Skip entries whose course was deleted from the catalogue
    if (!entry.course) continue;

    const slots = [...(entry.slots || [])].sort(
      (a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime)
    );

    const sections = SECTION_TYPES.map(({ type, label }) => ({
      type,
      label,
      slots: slots
        .filter((s) => s.type === type)
        .map((s) => ({ day: s.day, startTime: s.startTime, endTime: s.endTime, location: s.location || '' })),
    })).filter((section) => section.slots.length > 0);

    courses.push({
      courseId: entry.course._id,
      code: entry.course.code,
      name: entry.course.name,
      creditHours: entry.course.creditHours || 0,
      sections,
    });
  }

  courses.sort((a, b) => a.code.localeCompare(b.code));
  const totalCreditHours = courses.reduce((sum, c) => sum + c.creditHours, 0);

  return { courses, totalCreditHours };
}

// ---------- PDF ----------

function capitalize(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}

// Draws the weekly calendar: one row per day, one column per fixed time slot
function drawSchedulePdf(doc, data) {
  const margin = doc.page.margins.left;
  const pageWidth = doc.page.width - margin * 2;

  // Header: student info, term and (for advising students) the schedule status
  doc.font('Helvetica-Bold').fontSize(18).text('Weekly Schedule', margin, margin);
  doc.font('Helvetica').fontSize(10).moveDown(0.3);
  const { student } = data;
  const info = [
    `${student.fullName}${student.studentId ? ` (${student.studentId})` : ''}`,
    student.major && `${student.major}${student.currentSemester ? `, Semester ${student.currentSemester}` : ''}`,
    data.group && `Group ${data.group}`,
    `Term: ${data.term}`,
    data.statusLabel && `Status: ${data.statusLabel}`,
  ].filter(Boolean);
  doc.text(info.join('   |   '));

  const columns = TIME_SLOTS;
  const top = doc.y + 14;
  const dayColWidth = 80;
  const headerHeight = 22;
  const colWidth = (pageWidth - dayColWidth) / columns.length;
  const rowHeight = (doc.page.height - margin - top - headerHeight) / DAYS.length;

  doc.lineWidth(0.5).strokeColor('#999999');

  // Column headers
  doc.rect(margin, top, pageWidth, headerHeight).fillAndStroke('#e8e8e8', '#999999');
  doc.fillColor('#000000').font('Helvetica-Bold').fontSize(9);
  doc.text('Day', margin + 4, top + 7, { width: dayColWidth - 8 });
  columns.forEach((col, i) => {
    doc.text(`${col.startTime} - ${col.endTime}`, margin + dayColWidth + i * colWidth, top + 7, {
      width: colWidth,
      align: 'center',
    });
  });

  data.days.forEach((dayData, row) => {
    const y = top + headerHeight + row * rowHeight;

    doc.rect(margin, y, dayColWidth, rowHeight).stroke();
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(9);
    doc.text(dayData.day, margin + 4, y + rowHeight / 2 - 5, { width: dayColWidth - 8 });

    if (dayData.isDayOff) {
      doc.rect(margin + dayColWidth, y, pageWidth - dayColWidth, rowHeight).fillAndStroke('#f5f5f5', '#999999');
      doc.fillColor('#777777').font('Helvetica-Oblique').fontSize(10);
      doc.text('Day off', margin + dayColWidth, y + rowHeight / 2 - 5, {
        width: pageWidth - dayColWidth,
        align: 'center',
      });
      return;
    }

    columns.forEach((col, i) => {
      const x = margin + dayColWidth + i * colWidth;
      doc.rect(x, y, colWidth, rowHeight).stroke();

      const sessions = dayData.sessions.filter(
        (s) => s.startTime === col.startTime && s.endTime === col.endTime
      );
      if (!sessions.length) return;

      // Normally one session per cell; stack them if a clash ever slips through.
      // Text is cut with "..." once it reaches the bottom of the cell.
      const bottom = y + rowHeight - 4;
      let cursor = y + 4;
      for (const s of sessions) {
        const lines = [
          ['Helvetica-Bold', 8.5, '#000000', s.courseCode],
          ['Helvetica', 7.5, '#000000', s.courseName],
          ['Helvetica', 7.5, '#444444', [capitalize(s.type), s.location].filter(Boolean).join(' - ')],
        ];
        for (const [font, size, color, text] of lines) {
          if (!text || cursor >= bottom - size) continue;
          doc.font(font).fontSize(size).fillColor(color);
          doc.text(text, x + 4, cursor, { width: colWidth - 8, height: bottom - cursor, ellipsis: true });
          cursor = doc.y;
        }
      }
    });
  });
}

// Streams the schedule as a PDF. 'attachment' downloads it, 'inline' opens it for printing.
function sendSchedulePdf(res, data, disposition) {
  const filename = `schedule-${data.student.studentId || 'student'}-${data.term}`.replace(/[^\w-]+/g, '-');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${filename}.pdf"`);

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
  doc.pipe(res);
  drawSchedulePdf(doc, data);
  doc.end();
}

// ---------- Handlers ----------

// GET /api/schedule/me  (Student)
// The student's own schedule: normal = processed only, advising = ready for review or processed.
async function viewMySchedule(req, res, next) {
  try {
    const { student, schedule } = await getOwnSchedule(req.user);
    res.json(scheduleResponse(student, schedule));
  } catch (err) {
    next(err);
  }
}

// GET /api/schedule/students/:studentId  (Advisor, Coordinator, Administrator)
async function viewSchedule(req, res, next) {
  try {
    const { student, schedule } = await getStudentSchedule(req.user, req.params.studentId);
    res.json(scheduleResponse(student, schedule));
  } catch (err) {
    next(err);
  }
}

// GET /api/schedule/me/pdf  or  /api/schedule/students/:studentId/pdf
// Downloads the schedule as a PDF file.
async function downloadSchedule(req, res, next) {
  try {
    const { student, schedule } = await resolveSchedule(req.user, req.params.studentId);
    sendSchedulePdf(res, scheduleResponse(student, schedule), 'attachment');
  } catch (err) {
    next(err);
  }
}

// GET /api/schedule/me/print  or  /api/schedule/students/:studentId/print
// Same PDF, but opened in the browser so it can be printed.
async function printSchedule(req, res, next) {
  try {
    const { student, schedule } = await resolveSchedule(req.user, req.params.studentId);
    sendSchedulePdf(res, scheduleResponse(student, schedule), 'inline');
  } catch (err) {
    next(err);
  }
}

// GET /api/schedule/me/courses  (Student)
// The courses in the student's schedule, their credit hours and the total.
// Same visibility rules as viewMySchedule (no drafts / unprocessed schedules).
async function getRegisteredCourses(req, res, next) {
  try {
    const { schedule } = await getOwnSchedule(req.user);
    const { courses, totalCreditHours } = buildRegisteredCourses(schedule);
    res.json({ term: schedule.term, courses, totalCreditHours });
  } catch (err) {
    next(err);
  }
}

// GET /api/schedule/me/swappable-groups  (Normal student)
// Other groups with the same courses (same major + semester) and each group's weekly schedule.
async function viewSwappableSchedules(req, res, next) {
  try {
    res.json(await getSwappableGroups(req.user));
  } catch (err) {
    next(err);
  }
}

module.exports = {
  viewMySchedule,
  viewSwappableSchedules,
  viewSchedule,
  downloadSchedule,
  printSchedule,
    getRegisteredCourses,
  getOwnSchedule,
  getSwappableGroups,
  courseKey,
  buildWeek,
};

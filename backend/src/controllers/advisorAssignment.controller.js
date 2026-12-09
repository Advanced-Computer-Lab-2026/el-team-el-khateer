// Owner: M3 (Jolie) | Requirements 14, 15: assign/reassign advisors and view my advisor
const User = require('../models/User');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const { HttpError } = require('../middleware/errorHandler');
const { notify } = require('../services/notificationService');
const { cancelStudentMeetingsWithAdvisor } = require('../services/officeHours'); // Sprint 3: office hours

// Same rule as advisor.controller.js: in the advising system unless explicitly removed
const IN_SYSTEM = { isInAdvisingSystem: { $ne: false } };

// Only the fields the frontend needs about a person
function personSummary(person) {
  return person ? { fullName: person.fullName, email: person.email } : null;
}

// GET /api/advisors/assignments  (Coordinator, Req 14)
// Advising students with their current advisor, plus the advisors that can be assigned.
async function listAssignments(req, res, next) {
  try {
    const students = await User.find({ role: 'student', studentType: 'advising' })
      .populate('advisor', 'fullName email isInAdvisingSystem')
      .sort({ studentId: 1 });

    // Only active advisors who are in the advising system can receive students
    const advisors = await User.find({ role: 'advisor', isActive: true, ...IN_SYSTEM }).sort({
      fullName: 1,
    });

    res.json({
      students: students.map((s) => ({
        studentId: s.studentId,
        fullName: s.fullName,
        email: s.email,
        major: s.major,
        currentSemester: s.currentSemester,
        advisor: s.advisor
          ? { ...personSummary(s.advisor), isInAdvisingSystem: s.advisor.isInAdvisingSystem !== false }
          : null,
      })),
      advisors: advisors.map(personSummary),
    });
  } catch (err) {
    next(err);
  }
}

// PUT /api/advisors/assignments/:studentId  body: { advisorEmail }  (Coordinator, Req 14)
// Assigns or reassigns an advisor. Only the student's `advisor` field changes, so their
// schedule, requests and plans are untouched, and every assignment is kept in the history.
async function assignAdvisor(req, res, next) {
  try {
    const student = await User.findOne({ role: 'student', studentId: req.params.studentId });
    if (!student) throw new HttpError(404, 'No student found with this student ID');
    if (student.studentType !== 'advising') {
      throw new HttpError(400, 'Only advising students can be assigned an advisor');
    }

    const advisorEmail = String(req.body.advisorEmail || '').trim().toLowerCase();
    if (!advisorEmail) throw new HttpError(400, 'Please choose an advisor');
    const advisor = await User.findOne({ email: advisorEmail, role: 'advisor' });
    if (!advisor) throw new HttpError(404, 'No advisor account found with this email');
    if (advisor.isInAdvisingSystem === false) {
      throw new HttpError(409, `${advisor.fullName} is not in the advising system`);
    }
    if (!advisor.isActive) {
      throw new HttpError(409, `${advisor.fullName}'s account is deactivated`);
    }
    if (student.advisor && student.advisor.equals(advisor._id)) {
      throw new HttpError(409, `${advisor.fullName} is already ${student.fullName}'s advisor`);
    }

    const now = new Date();
    const previousAdvisorId = student.advisor;

    // Close the current history record (if any)
    const closed = await AdvisorAssignment.findOneAndUpdate(
      { student: student._id, endedAt: null },
      { endedAt: now }
    );
    // Seeded students have an advisor but no history yet: record that advisor before replacing them
    if (!closed && previousAdvisorId) {
      await AdvisorAssignment.create({
        student: student._id,
        advisor: previousAdvisorId,
        assignedAt: null, // unknown: assigned before history tracking started
        endedAt: now,
      });
    }

    // Open the new history record and update the student's current advisor
    await AdvisorAssignment.create({
      student: student._id,
      advisor: advisor._id,
      assignedBy: req.user._id,
      assignedAt: now,
    });
    student.advisor = advisor._id;
    await student.save();

    // Sprint 3: a booked meeting with the OLD advisor no longer makes sense; cancel it and tell the student
    const meetingsCancelled = previousAdvisorId
      ? await cancelStudentMeetingsWithAdvisor(student._id, previousAdvisorId, req.user._id)
      : 0;

    await notify(
      advisor._id,
      'STUDENT_ASSIGNED',
      { studentName: student.fullName, studentId: student.studentId },
      { related: { kind: 'student', id: String(student._id) } }
    );

    res.json({
      message: previousAdvisorId
        ? `${student.fullName} was reassigned to ${advisor.fullName}`
        : `${advisor.fullName} was assigned to ${student.fullName}`,
      meetingsCancelled,
      student: {
        studentId: student.studentId,
        fullName: student.fullName,
        advisor: personSummary(advisor),
      },
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/advisors/assignments/:studentId/history  (Coordinator, Req 14)
// Every advisor the student has had, newest first (shows the preserved advisor history).
async function getAssignmentHistory(req, res, next) {
  try {
    const student = await User.findOne({ role: 'student', studentId: req.params.studentId });
    if (!student) throw new HttpError(404, 'No student found with this student ID');

    const history = await AdvisorAssignment.find({ student: student._id })
      .populate('advisor', 'fullName email')
      .populate('assignedBy', 'fullName email')
      .sort({ _id: -1 }); // newest record first (ids grow with creation time)

    res.json(
      history.map((h) => ({
        advisor: personSummary(h.advisor),
        assignedBy: personSummary(h.assignedBy),
        assignedAt: h.assignedAt,
        endedAt: h.endedAt,
        current: h.endedAt === null,
      }))
    );
  } catch (err) {
    next(err);
  }
}

// GET /api/advisors/me  (Advising Student, Req 15)
// The name and GUC email of the logged-in advising student's assigned advisor.
async function getMyAdvisor(req, res, next) {
  try {
    await req.user.populate('advisor', 'fullName email');
    res.json({ advisor: personSummary(req.user.advisor) });
  } catch (err) {
    next(err);
  }
}

module.exports = { listAssignments, assignAdvisor, getAssignmentHistory, getMyAdvisor };
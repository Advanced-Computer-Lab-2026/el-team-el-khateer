// Why a student is an Advising Student (req 59): probation, more than two failed courses in a
// season, unattended courses, undeclared CS or DMET major, or a transfer. One definition, used by
// GET /api/advising-info/:studentId and by the Advising Students reason filter (req 52).
const AcademicRecord = require('../models/AcademicRecord');
const { isProbation } = require('./creditHours');
const { getFinalGrade, isFailingGrade } = require('./remainingCourses');
const { getMandatoryCandidates } = require('./mandatoryCourses');

const ADVISING_REASONS = [
  { value: 'probation', label: 'Probation (GPA 3.70 or above)' },
  { value: 'failed', label: 'More than two failed courses in one season' },
  { value: 'unattended', label: 'Unattended courses' },
  { value: 'undeclared', label: 'Undeclared CS or DMET major' },
  { value: 'transfer', label: 'Transfer from another major/university' },
];

// `records`: the student's AcademicRecords with `course` and `term` populated.
async function getAdvisingReasons(student, records) {
  const reasons = [];

  if (isProbation(student)) {
    reasons.push({ code: 'probation', label: 'Probation (GPA 3.70 or above)' });
  }

  const failedPerTerm = new Map();
  for (const record of records) {
    if (record.status !== 'completed' || !record.course) continue;
    if (!isFailingGrade(getFinalGrade(record))) continue;
    const key = String(record.term && record.term._id ? record.term._id : record.term);
    failedPerTerm.set(key, (failedPerTerm.get(key) || 0) + 1);
  }
  if ([...failedPerTerm.values()].some((count) => count > 2)) {
    reasons.push({ code: 'failed', label: 'More than two failed courses in one season' });
  }

  if (!student.major) {
    reasons.push({ code: 'undeclared', label: 'Undeclared CS or DMET major' });
  } else {
    const { unattended } = await getMandatoryCandidates(student, records);
    if (unattended.length) {
      reasons.push({ code: 'unattended', label: `Unattended courses (${unattended.length})` });
    }
  }

  if (student.transferredFrom) {
    reasons.push({ code: 'transfer', label: `Transfer from ${student.transferredFrom}` });
  }

  return reasons;
}

// Reasons for many students: the academic records come in one query. Returns Map<studentId, [code]>.
async function loadAdvisingReasonCodes(students) {
  const codesById = new Map();
  if (!students.length) return codesById;

  const records = await AcademicRecord.find({ student: { $in: students.map((s) => s._id) } })
    .populate('course', 'code name creditHours type')
    .populate('term', 'season academicYear')
    .lean();
  const byStudent = new Map();
  for (const record of records) {
    const key = String(record.student);
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key).push(record);
  }

  for (const student of students) {
    const reasons = await getAdvisingReasons(student, byStudent.get(String(student._id)) || []);
    codesById.set(String(student._id), reasons.map((r) => r.code));
  }
  return codesById;
}

module.exports = { ADVISING_REASONS, getAdvisingReasons, loadAdvisingReasonCodes };

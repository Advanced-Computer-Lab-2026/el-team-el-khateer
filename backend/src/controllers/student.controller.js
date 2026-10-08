const mongoose = require('mongoose');
const User = require('../models/User');
const { getWorkflowStatus, getBlockingStep, getLastUpdate } = require('../services/workflowStatus');
const { loadWorkflowFacts } = require('../services/workflowFacts');

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// GET / - list students with workflow status, blocking step and last update (req 6);
// supports search (req 7) and filters (req 8) via query params
async function listStudents(req, res, next) {
  try {
    const {
      search, studentType, advisor, major, currentSemester,
      academicStanding, workflowStatus, blockingStep, accountStatus,
    } = req.query;

    const query = { role: 'student' };

    // Req 7: search by student ID, full name or GUC email
    if (search && search.trim()) {
      const rx = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ studentId: rx }, { fullName: rx }, { email: rx }];
    }

    // Req 8: filters that map directly to stored fields
    if (studentType) query.studentType = studentType;
    if (major) query.major = major;
    if (academicStanding) query.academicStanding = academicStanding;
    if (currentSemester) query.currentSemester = Number(currentSemester);
    if (accountStatus === 'active') query.isActive = true;
    if (accountStatus === 'inactive') query.isActive = false;
    if (advisor) {
      if (!mongoose.isValidObjectId(advisor)) return res.json([]);
      query.advisor = advisor;
    }

    const students = await User.find(query)
      .select('fullName email studentId studentType major currentSemester academicStanding advisor isActive updatedAt')
      .populate('advisor', 'fullName email')
      .sort({ studentId: 1 })
      .lean();

    // One query for every listed student's schedule, not one query per row
    const factsById = await loadWorkflowFacts(students.map((s) => s._id));

    let data = students.map((s) => {
      const facts = factsById.get(String(s._id)) || {};
      const status = getWorkflowStatus(s, facts);
      return {
        ...s,
        workflowStatus: status,
        blockingStep: getBlockingStep(status),
        lastUpdate: getLastUpdate(s, facts),
      };
    });

    // Req 8: calculated fields are filtered after the status is computed
    if (workflowStatus) data = data.filter((s) => s.workflowStatus === workflowStatus);
    if (blockingStep) data = data.filter((s) => s.blockingStep === blockingStep);

    res.json(data);
  } catch (err) {
    next(err);
  }
}

module.exports = { listStudents };
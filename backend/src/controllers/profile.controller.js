// Owner: M3 (Jolie) | Requirement 4: view my profile information applicable to my role
const { getStudentWorkflow } = require('../services/workflowFacts'); // M4: same status as the Students list

// GET /api/profile  (any logged-in role)
// Always returns the profile of the logged-in user only (req.user, set by the protect middleware).
async function getMyProfile(req, res, next) {
  try {
    const user = req.user;

    // Fields every role sees
    const profile = {
      fullName: user.fullName,
      email: user.email,
      role: user.role,
    };

    // Extra fields only students see
    if (user.role === 'student') {
      // Replace the advisor's id with their name and email
      await user.populate('advisor', 'fullName email');

      profile.studentId = user.studentId;
      profile.studentType = user.studentType;
      profile.major = user.major;
      profile.currentSemester = user.currentSemester;
      profile.academicStanding = user.academicStanding;
      profile.advisor = user.advisor
        ? { fullName: user.advisor.fullName, email: user.advisor.email }
        : null;
      // System-calculated status, the same calculation as the Students list (M4)
      const { workflowStatus } = await getStudentWorkflow(user);
      // Req 31: drafts are hidden from the student, so a draft shows as "Not Started" here
      profile.scheduleStatus = workflowStatus === 'Draft' ? 'Not Started' : workflowStatus;
    }

    res.json(profile);
  } catch (err) {
    next(err);
  }
}

module.exports = { getMyProfile };
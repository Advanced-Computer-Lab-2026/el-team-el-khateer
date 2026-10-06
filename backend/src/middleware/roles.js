const { HttpError } = require('./errorHandler');

// Use AFTER protect: router.get('/', protect, authorize('coordinator', 'administrator'), handler)
// Roles: 'student' | 'advisor' | 'coordinator' | 'administrator'
// For student-type checks use authorizeStudentType('advising') / ('normal').
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'You are not allowed to do this'));
    }
    next();
  };
}

function authorizeStudentType(...types) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== 'student' || !types.includes(req.user.studentType)) {
      return next(new HttpError(403, 'You are not allowed to do this'));
    }
    next();
  };
}

module.exports = { authorize, authorizeStudentType };

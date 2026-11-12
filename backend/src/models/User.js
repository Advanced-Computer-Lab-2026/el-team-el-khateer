const mongoose = require('mongoose');

const STUDENT_DOMAIN = '@student.guc.edu.eg';
const STAFF_DOMAIN = '@guc.edu.eg';

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['student', 'advisor', 'coordinator', 'administrator'],
      required: true,
    },
    isActive: { type: Boolean, default: true }, // req 10: inactive accounts cannot log in
    
    // ---- Advisor field (M3) ----
    isInAdvisingSystem: {
      type: Boolean,
      // Only advisors get this field (true = in the advising system). Other roles don't store it.
      default: function () {
        return this.role === 'advisor' ? true : undefined;
      },
    }, // reqs 11, 12: Coordinator adds/removes advisors without deleting them

    // ---- Student-only fields ----
    studentType: { type: String, enum: ['normal', 'advising'] },
    studentId: { type: String, unique: true, sparse: true, match: /^\d{2}-\d{4,5}$/ }, // e.g. 64-12345
    faculty: { type: String, default: 'MET' },
    major: { type: String, enum: ['CS', 'DMET'] },
    currentSemester: { type: Number, min: 1 },
    studyGroup: { type: String },
    gpa: { type: Number },
    academicStanding: { type: String, enum: ['Probation', 'Good Academic Standing'] },
    probationCount: { type: Number, default: 0, min: 0 },
    consecutiveProbationSemesters: { type: Number, default: 0, min: 0 },
    lastProbationWarningSentAt: { type: Date },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // advising students only (req 14)
    transferredFrom: { type: String, trim: true },
  },
  { timestamps: true }
);

// Email domain must match the role (req 1).
userSchema.pre('validate', function (next) {
  if (this.role === 'student' && !this.email.endsWith(STUDENT_DOMAIN)) {
    return next(new Error(`Student emails must end with ${STUDENT_DOMAIN}`));
  }
  if (this.role !== 'student' && !this.email.endsWith(STAFF_DOMAIN)) {
    return next(new Error(`Staff emails must end with ${STAFF_DOMAIN}`));
  }
  if (this.role === 'student' && !this.studentType) {
    return next(new Error('Students must have a studentType (normal or advising)'));
  }
  next();
});

// Never send the hash to the client.
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);

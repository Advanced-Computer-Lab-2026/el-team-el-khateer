// Owner: M1 - history of schedule processing and reopening (reqs 81, 82; shown in Part 2 reqs 123-126).
// Append-only: a history record is never edited. Student and staff details are copied
// ("snapshots") at the time of the action, so the history stays correct even if a name
// or email changes later.
const mongoose = require('mongoose');

const ACTIONS = ['Processed', 'Reopened'];
const STAFF_ROLES = ['advisor', 'coordinator', 'administrator'];

const scheduleActivitySchema = new mongoose.Schema(
  {
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'AdvisingSchedule', required: true },

    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    studentNumber: { type: String, required: true, trim: true }, // student ID, e.g. 64-10001

    action: { type: String, enum: ACTIONS, required: true },
    version: { type: Number, required: true, min: 1 }, // schedule version at the time of the action

    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    staffName: { type: String, required: true, trim: true },
    staffEmail: { type: String, required: true, trim: true, lowercase: true },
    staffRole: { type: String, enum: STAFF_ROLES, required: true },

    // Required when reopening (req 82), empty for "Processed".
    reason: {
      type: String,
      trim: true,
      required: [
        function () { return this.action === 'Reopened'; },
        'A reason is required when reopening a schedule',
      ],
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } } // createdAt = date and time of the action
);

// Indexes for the Part 2 history page (list newest first, search by student, filter by action).
scheduleActivitySchema.index({ createdAt: -1 });
scheduleActivitySchema.index({ student: 1, createdAt: -1 });
scheduleActivitySchema.index({ studentNumber: 1, createdAt: -1 });
scheduleActivitySchema.index({ action: 1, createdAt: -1 });
scheduleActivitySchema.index({ schedule: 1, createdAt: -1 });

// Append-only guard: existing records cannot be edited.
const READ_ONLY_MESSAGE = 'Schedule history is append-only: records cannot be edited';
scheduleActivitySchema.pre('save', function (next) {
  if (!this.isNew) return next(new Error(READ_ONLY_MESSAGE));
  next();
});
scheduleActivitySchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'replaceOne'],
  function (next) {
    next(new Error(READ_ONLY_MESSAGE));
  }
);

scheduleActivitySchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.__v;
    return ret;
  },
});

const ScheduleActivity = mongoose.model('ScheduleActivity', scheduleActivitySchema);
ScheduleActivity.ACTIONS = ACTIONS;

module.exports = ScheduleActivity;
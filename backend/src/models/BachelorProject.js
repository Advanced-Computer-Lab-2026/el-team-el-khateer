const mongoose = require('mongoose');

// Owner: M4 - req 60. One bachelor project per advising schedule (the schedule's draft is the one edited).
const bachelorProjectSchema = new mongoose.Schema(
  {
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'AdvisingSchedule', required: true, unique: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    season: { type: String, enum: ['Winter', 'Spring'], required: true }, // when the project is taken
    addedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BachelorProject', bachelorProjectSchema);
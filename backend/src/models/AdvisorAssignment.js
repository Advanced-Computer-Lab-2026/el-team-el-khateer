// Owner: M3 (Jolie) | Requirement 14: advisor history (one record per advisor assignment)
const mongoose = require('mongoose');

const advisorAssignmentSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // the Coordinator who assigned
  assignedAt: { type: Date, default: Date.now },
  endedAt: { type: Date, default: null }, // null = this is the student's current advisor
});

// Fast lookup of a student's history and current assignment
advisorAssignmentSchema.index({ student: 1, endedAt: 1 });

module.exports = mongoose.model('AdvisorAssignment', advisorAssignmentSchema);
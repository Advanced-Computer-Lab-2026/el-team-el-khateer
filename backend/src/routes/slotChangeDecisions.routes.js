const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const SlotChangeRequest = require('../models/SlotChangeRequest');
const { getScope } = require('../services/slotChangeReview.adapter');
const { HttpError } = require('../middleware/errorHandler');

// Owner: M7   |   Requirement: 46
// Do NOT edit app.js - this file is already mounted.
router.get('/:id', protect, authorize('advisor', 'coordinator'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid slot-change request id');
    }

    const scope = await getScope(req.user);
    const filter = { _id: req.params.id };
    if (!scope.all) filter.student = { $in: scope.studentIds };

    const request = await SlotChangeRequest.findOne(filter)
      .populate('student', 'fullName studentId email')
      .populate('course', 'code name')
      .populate('term', 'season academicYear')
      .populate('respondedBy', 'fullName role')
      .lean();

    if (!request) throw new HttpError(404, 'Slot-change request not found');

    res.json({
      request: {
        id: request._id,
        student: request.student
          ? {
              id: request.student._id,
              fullName: request.student.fullName,
              studentId: request.student.studentId,
              email: request.student.email,
            }
          : null,
        course: request.course
          ? { id: request.course._id, code: request.course.code, name: request.course.name }
          : null,
        term: request.term ? `${request.term.season} ${request.term.academicYear}` : null,
        componentType: request.componentType,
        currentSlot: request.currentSlot || null,
        replacementSlot: request.replacementSlot || null,
        preferenceNote: request.preferenceNote || '',
        status: SlotChangeRequest.STATUS_LABELS[request.status] || request.status,
        responseNote: request.responseNote || '',
        respondedBy: request.respondedBy
          ? { fullName: request.respondedBy.fullName, role: request.respondedBy.role }
          : null,
        respondedAt: request.respondedAt || null,
        submittedAt: request.createdAt,
        withdrawnAt: request.withdrawnAt || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const { duplicateOfferings } = require('../services/offeringCopy');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const {
  listOfferings, getOffering, createOffering,
  updateOffering, addSlot, updateSlot,
  deleteOffering, deleteSlot,
  setOfferingStatus, setTermStatus,
} = require('../controllers/offering.controller');

// Owner: M7   |   Requirements: 22, 23, 25, 26, 27
// Only the administrator manages offerings (22, 23, 25, 26, 27 are all Administrator requirements).
const admin = [protect, authorize('administrator')];

// 22 create, 23 view
router.get('/', ...admin, listOfferings);
router.post('/', ...admin, createOffering);

// 24: copy offerings from an earlier term into draft offerings in a later term.
router.post('/duplicate', ...admin, async (req, res, next) => {
  try {
    const result = await duplicateOfferings(
      req.body && req.body.sourceTermId,
      req.body && req.body.targetTermId
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// 27 publish / unpublish every offering of a term (this path is longer than '/:id/...' so it never clashes with it)
router.patch('/term/:termId/status', ...admin, setTermStatus);

router.get('/:id', ...admin, getOffering);

// 25 update an offering or one of its slots
router.put('/:id', ...admin, updateOffering);
router.post('/:id/slots', ...admin, addSlot);
router.put('/:id/slots/:slotId', ...admin, updateSlot);

// 26 delete an offering or one of its slots
router.delete('/:id', ...admin, deleteOffering);
router.delete('/:id/slots/:slotId', ...admin, deleteSlot);

// 27 publish / unpublish one offering
router.patch('/:id/status', ...admin, setOfferingStatus);

module.exports = router;

const Offering = require('../models/Offering');
const offeringService = require('../services/offeringService');

// @desc    Get all offerings for a specific term
// @route   GET /api/offerings?term=ID
exports.getOfferings = async (req, res) => {
  try {
    const { term } = req.query;
    const filter = term ? { term } : {};
    const offerings = await Offering.find(filter).populate('course term');
    res.json(offerings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create a new offering
// @route   POST /api/offerings
exports.createOffering = async (req, res) => {
  try {
    const offeringData = req.body;

    // Conflict Check: If there are slots, check if the rooms are available
    if (offeringData.slots && offeringData.slots.length > 0) {
      for (const slot of offeringData.slots) {
        const conflict = await offeringService.checkConflicts(null, slot);
        if (conflict.hasConflict) {
          return res.status(409).json({ message: conflict.reason });
        }
      }
    }

    const offering = await Offering.create(offeringData);
    res.status(201).json({ message: 'Offering created successfully', offering });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update an existing offering
// @route   PUT /api/offerings/:id
exports.updateOffering = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    // 1. If slots are being updated, check for room conflicts
    if (updateData.slots && updateData.slots.length > 0) {
      for (const slot of updateData.slots) {
        const conflict = await offeringService.checkConflicts(id, slot);
        if (conflict.hasConflict) {
          return res.status(409).json({ message: conflict.reason });
        }
      }
    }

    // 2. If status is being changed to 'draft' (unpublishing)
    if (updateData.status === 'draft') {
      const validation = await offeringService.validateUnpublish(id);
      if (!validation.canUnpublish) {
        return res.status(409).json({ message: validation.reason });
      }
    }

    const offering = await Offering.findByIdAndUpdate(id, updateData, {
      new: true,
      runValidators: true,
    });

    if (!offering) {
      return res.status(404).json({ message: 'Offering not found' });
    }

    res.json({ message: 'Offering updated successfully', offering });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Toggle status specifically (Publish/Unpublish)
// @route   PATCH /api/offerings/:id/status
exports.setOfferingStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body; // 'published' or 'draft'

    if (!['published', 'draft'].includes(status)) {
      return res.status(400).json({ message: 'Invalid status value' });
    }

    // BLOCK: If trying to unpublish, check if students are processed
    if (status === 'draft') {
      const validation = await offeringService.validateUnpublish(id);
      if (!validation.canUnpublish) {
        return res.status(409).json({ message: validation.reason });
      }
    }

    const offering = await Offering.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true }
    );

    if (!offering) {
      return res.status(404).json({ message: 'Offering not found' });
    }

    res.json({ message: `Offering status updated to ${status}`, offering });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete an offering
// @route   DELETE /api/offerings/:id
exports.deleteOffering = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if it can be deleted (similar logic to unpublish)
    const validation = await offeringService.validateUnpublish(id);
    if (!validation.canUnpublish) {
      return res.status(409).json({ message: 'Cannot delete offering: students are already processed into this offering.' });
    }

    const offering = await Offering.findByIdAndDelete(id);
    if (!offering) {
      return res.status(404).json({ message: 'Offering not found' });
    }

    res.json({ message: 'Offering deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get details of a single offering
// @route   GET /api/offerings/:id
exports.getOfferingById = async (req, res) => {
  try {
    const offering = await Offering.findById(req.params.id).populate('course term');
    if (!offering) {
      return res.status(404).json({ message: 'Offering not found' });
    }
    res.json(offering);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

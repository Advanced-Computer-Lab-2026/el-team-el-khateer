 const Offering = require('../models/Offering');
  const offeringService = require('../services/offeringService');

  // @desc    Get all offerings for a specific term
  // @route   GET /api/offerings?term=ID
  exports.listOfferings = async (req, res) => {
    try {
      const { term } = req.query;
      const filter = term ? { term } : {};
      const offerings = await Offering.find(filter).populate('course term');
      res.json(offerings);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    Get details of a single offering
  // @route   GET /api/offerings/:id
  exports.getOffering = async (req, res) => {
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

  // @desc    Create a new offering
  // @route   POST /api/offerings
  exports.createOffering = async (req, res) => {
    try {
      const offeringData = req.body;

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

      if (updateData.slots && updateData.slots.length > 0) {
        for (const slot of updateData.slots) {
          const conflict = await offeringService.checkConflicts(id, slot);
          if (conflict.hasConflict) {
            return res.status(409).json({ message: conflict.reason });
          }
        }
      }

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

  // @desc    Add a new slot to an offering
  // @route   POST /api/offerings/:id/slots
  exports.addSlot = async (req, res) => {
    try {
      const { id } = req.params;
      const slotData = req.body;

      const conflict = await offeringService.checkConflicts(id, slotData);
      if (conflict.hasConflict) {
        return res.status(409).json({ message: conflict.reason });
      }

      const offering = await Offering.findByIdAndUpdate(
        id,
        { $push: { slots: slotData } },
        { new: true, runValidators: true }
      );

      res.json({ message: 'Slot added successfully', offering });
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  };

  // @desc    Update a specific slot
  // @route   PUT /api/offerings/:id/slots/:slotId
  exports.updateSlot = async (req, res) => {
    try {
      const { id, slotId } = req.params;
      const slotData = req.body;

      const conflict = await offeringService.checkConflicts(id, slotData);
      if (conflict.hasConflict) {
        return res.status(409).json({ message: conflict.reason });
      }

      const offering = await Offering.findOneAndUpdate(
        { _id: id, 'slots._id': slotId },
        { $set: { 'slots.$': slotData } },
        { new: true, runValidators: true }
      );

      res.json({ message: 'Slot updated successfully', offering });
    } catch (error) {
      res.status(400).json({ message: error.message });
    }
  };

  // @desc    Delete an offering
  // @route   DELETE /api/offerings/:id
  exports.deleteOffering = async (req, res) => {
    try {
      const { id } = req.params;
      const validation = await offeringService.validateUnpublish(id);
      if (!validation.canUnpublish) {
        return res.status(409).json({ message: 'Cannot delete: students are already processed.' });
      }

      await Offering.findByIdAndDelete(id);
      res.json({ message: 'Offering deleted successfully' });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    Delete a specific slot
  // @route   DELETE /api/offerings/:id/slots/:slotId
  exports.deleteSlot = async (req, res) => {
    try {
      const { id, slotId } = req.params;
      await Offering.findByIdAndUpdate(id, { $pull: { slots: { _id: slotId } } });
      res.json({ message: 'Slot deleted successfully' });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    Toggle status specifically (Publish/Unpublish)
  // @route   PATCH /api/offerings/:id/status
  exports.setOfferingStatus = async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (status === 'draft') {
        const validation = await offeringService.validateUnpublish(id);
        if (!validation.canUnpublish) {
          return res.status(409).json({ message: validation.reason });
        }
      }

      const offering = await Offering.findByIdAndUpdate(id, { status }, { new: true });
      res.json({ message: `Status updated to ${status}`, offering });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };

  // @desc    Publish/Unpublish all offerings of a term
  // @route   PATCH /api/offerings/term/:termId/status
  exports.setTermStatus = async (req, res) => {
    try {
      const { termId } = req.params;
      const { status } = req.body;

      if (status === 'draft') {
        // Check all offerings in this term for processed schedules
        const offerings = await Offering.find({ term: termId });
        for (const off of offerings) {
          const validation = await offeringService.validateUnpublish(off._id);
          if (!validation.canUnpublish) {
            return res.status(409).json({ message: `Offering ${off.course} cannot be unpublished.` });
          }
        }
      }

      await Offering.updateMany({ term: termId }, { status });
      res.json({ message: `All offerings in term updated to ${status}` });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  };
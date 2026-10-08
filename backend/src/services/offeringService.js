const Offering = require('../models/Offering');
  const StudentSchedule = require('../models/StudentSchedule');

  const offeringService = {
    /**
     * Checks if an offering can be unpublished.
     * It is blocked if any student has a 'processed' schedule
     * that contains this offering.
     */
    async validateUnpublish(offeringId) {
      const offering = await Offering.findById(offeringId);
      if (!offering) {
        throw new Error('Offering not found');
      }

      // Find any processed schedule that contains this course
      // and has a slot matching one of the offering's slots.
      const conflict = await StudentSchedule.findOne({
        status: 'processed',
        'entries.course': offering.course,
        'entries.slots': {
          $elemMatch: {
            $in: offering.slots.map(s => ({
              day: s.day,
              startTime: s.startTime,
              endTime: s.endTime
            }))
          }
        }
      });

      if (conflict) {
        return {
          canUnpublish: false,
          reason: 'Cannot unpublish: students have already been processed into this offering.'
        };
      }

      return { canUnpublish: true };
    },

    /**
     * Check for room/time conflicts when creating/updating slots
     */
    async checkConflicts(offeringId, slotData) {
      // We look for other offerings that use the same room at the same time on the same day
      const conflict = await Offering.findOne({
        _id: { $ne: offeringId }, // exclude current offering
        'slots': {
          $elemMatch: {
            room: slotData.room,
            day: slotData.day,
            startTime: slotData.startTime,
            endTime: slotData.endTime
          }
        }
      });

      if (conflict) {
        return {
          hasConflict: true,
          reason: `Room ${slotData.room} is already occupied at this time.`
        };
      }

      return { hasConflict: false };
    }
  };

  module.exports = offeringService;
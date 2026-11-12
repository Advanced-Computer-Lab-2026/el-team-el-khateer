const mongoose = require('mongoose');
const Offering = require('../models/Offering');

function toObjectId(value, name) {
  if (!mongoose.isValidObjectId(value)) {
    throw new TypeError(`${name} must be a valid MongoDB ObjectId`);
  }
  return new mongoose.Types.ObjectId(value);
}

function updateOptions(session) {
  return session ? { session } : {};
}

/**
 * Atomically reserve one seat on an offering slot.
 *
 * Returns true when the counter was incremented, or false when the offering/slot
 * does not exist or the slot is already full. The capacity predicate is part of
 * the same MongoDB update as the increment, so concurrent requests cannot
 * overbook the slot.
 *
 * Pass a Mongoose session when this reservation is part of a larger transaction.
 */
async function reserveSeat(offeringId, slotId, { session } = {}) {
  const offeringObjectId = toObjectId(offeringId, 'offeringId');
  const slotObjectId = toObjectId(slotId, 'slotId');

  const hasCapacity = {
    $gt: [
      {
        $size: {
          $filter: {
            input: { $ifNull: ['$slots', []] },
            as: 'slot',
            cond: {
              $and: [
                { $eq: ['$$slot._id', slotObjectId] },
                {
                  $lt: [
                    { $ifNull: ['$$slot.assignedCount', 0] },
                    '$$slot.maxCapacity',
                  ],
                },
              ],
            },
          },
        },
      },
      0,
    ],
  };

  const result = await Offering.updateOne(
    {
      _id: offeringObjectId,
      slots: { $elemMatch: { _id: slotObjectId } },
      $expr: hasCapacity,
    },
    { $inc: { 'slots.$.assignedCount': 1 } },
    updateOptions(session)
  );

  return result.modifiedCount === 1 || result.nModified === 1;
}

/**
 * Atomically release one previously reserved seat.
 *
 * Returns true when the counter was decremented, or false when the offering/slot
 * does not exist or its counter is already zero. The lower bound is enforced by
 * the update predicate, so concurrent releases cannot make the count negative.
 *
 * Pass a Mongoose session when this release is part of a larger transaction.
 */
async function releaseSeat(offeringId, slotId, { session } = {}) {
  const offeringObjectId = toObjectId(offeringId, 'offeringId');
  const slotObjectId = toObjectId(slotId, 'slotId');

  const result = await Offering.updateOne(
    {
      _id: offeringObjectId,
      slots: {
        $elemMatch: {
          _id: slotObjectId,
          assignedCount: { $gt: 0 },
        },
      },
    },
    { $inc: { 'slots.$.assignedCount': -1 } },
    updateOptions(session)
  );

  return result.modifiedCount === 1 || result.nModified === 1;
}

module.exports = { reserveSeat, releaseSeat };

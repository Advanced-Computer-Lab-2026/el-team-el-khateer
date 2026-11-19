const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');

// LOCAL TEST ONLY (M8) - do not commit. Marks the paid / deferred [TEST M8] requests as cancelled,
// so the refund / cancel endpoints of req 102 can be tested.
(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const result = await ExtraHoursRequest.updateMany(
    { reason: /^\[TEST M8\]/, settlementStatus: { $in: ['paid', 'deferred'] } },
    { $set: { status: 'cancelled' } }
  );
  console.log(`Marked ${result.modifiedCount} request(s) as cancelled.`);
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
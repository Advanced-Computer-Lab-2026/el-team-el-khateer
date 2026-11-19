const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const Term = require('../models/Term');
const Course = require('../models/Course');
const ExtraHoursRequest = require('../models/ExtraHoursRequest');
const PaymentTransaction = require('../models/PaymentTransaction');
const WalletTransaction = require('../models/WalletTransaction');

// LOCAL TEST ONLY (M8) - do not commit. Creates approved, unpaid extra-hours requests for
// omar.hassan@student.guc.edu.eg and tops his wallet up to 5000 EGP, so req 91 can be tested.
const MARK = '[TEST M8]';

(async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const student = await User.findOne({ email: 'omar.hassan@student.guc.edu.eg' });
  const coordinator = await User.findOne({ email: 'coordinator@guc.edu.eg' });
  const advisor = (student && student.advisor && (await User.findById(student.advisor))) ||
    (await User.findOne({ email: 'mona.abdelrahman@guc.edu.eg' }));
  const term = await Term.findOne().sort({ termStart: -1 });
  const course = await Course.findOne();
  if (!student || !coordinator || !advisor || !term || !course) {
    throw new Error('Missing seed data. Run npm run seed first (need users, a term and a course).');
  }

  // Clean up an earlier run.
  const old = await ExtraHoursRequest.find({ student: student._id, reason: new RegExp(`^\\${MARK}`) });
  const oldIds = old.map((r) => r._id);
  await PaymentTransaction.deleteMany({ request: { $in: oldIds } });
  await ExtraHoursRequest.deleteMany({ _id: { $in: oldIds } });

  const pricePerHour = 1500;
  const make = (hours, label) => ({
    student: student._id,
    advisor: advisor._id,
    term: term._id,
    courses: [{
      course: course._id,
      code: course.code,
      name: course.name || course.title || course.code,
      creditHours: course.creditHours || course.credits || 3,
      hours,
      repeated: false,
      pricePerHour,
      amount: hours * pricePerHour,
    }],
    hours,
    amount: hours * pricePerHour,
    reason: `${MARK} ${label}`,
    status: 'approved',
    decidedBy: coordinator._id,
    decidedAt: new Date(),
    decisionNote: 'Approved for payment testing',
    settlementStatus: 'unpaid',
  });

  await ExtraHoursRequest.create(make(1, 'small request (1500 EGP, wallet can pay)'));
  await ExtraHoursRequest.create(make(6, 'large request (9000 EGP, more than the wallet)'));

  // Top the wallet up to 5000 (a 'refund' row is the only credit type the wallet has).
  const last = await WalletTransaction.findOne({ student: student._id }).sort({ date: -1, _id: -1 });
  const balance = last ? last.balanceAfter : 0;
  if (balance < 5000) {
    await WalletTransaction.create({
      student: student._id,
      type: 'refund',
      amount: 5000 - balance,
      relatedTo: 'TEST top-up',
      balanceAfter: 5000,
    });
  }

  console.log('Done. Log in as omar.hassan@student.guc.edu.eg and open My extra hours.');
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
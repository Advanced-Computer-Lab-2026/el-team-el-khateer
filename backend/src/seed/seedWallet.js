// Run with: npm run seed:wallet   (from /backend). Run AFTER npm run seed. M8 owns this file.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const WalletTransaction = require('../models/WalletTransaction');
const Wallet = require('../models/Wallet');

// Sample history per advising student: [type, amount, relatedTo, date]
const samples = {
  'omar.hassan@student.guc.edu.eg': [
    ['refund', 500, 'Refund: withdrawn course request #101', '2026-08-10'],
    ['payment', 200, 'Payment: slot change request #102', '2026-08-20'],
    ['refund', 150, 'Refund: cancelled request #103', '2026-09-02'],
    ['payment', 100, 'Payment: extra credit hours #104', '2026-09-15'],
  ],
  'sara.mostafa@student.guc.edu.eg': [
    ['refund', 300, 'Refund: course drop request #201', '2026-08-12'],
    ['payment', 120, 'Payment: slot change request #202', '2026-09-01'],
  ],
};

async function seedWallet() {
  await mongoose.connect(process.env.MONGO_URI);
  await WalletTransaction.deleteMany({});
  await Wallet.deleteMany({}); // the balance document is rebuilt from the ledger on first use

  for (const [email, items] of Object.entries(samples)) {
    const student = await User.findOne({ email });
    if (!student) {
      console.log(`Skipped ${email} (not found - run npm run seed first)`);
      continue;
    }
    let balance = 0;
    const docs = items.map(([type, amount, relatedTo, date]) => {
      balance += type === 'refund' ? amount : -amount;
      return { student: student._id, type, amount, relatedTo, date: new Date(date), balanceAfter: balance };
    });
    await WalletTransaction.insertMany(docs);
    console.log(`${email}: ${docs.length} transactions, final balance ${balance}`);
  }

  await mongoose.disconnect();
}

seedWallet().catch((err) => {
  console.error(err);
  process.exit(1);
});
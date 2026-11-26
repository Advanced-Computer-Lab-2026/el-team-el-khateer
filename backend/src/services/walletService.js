// Wallet balance and its two moves (reqs 89, 91, 102). Every payment and refund goes through here.
//   debit  - atomic: the balance check is part of the update, so concurrent payments cannot overdraw
//   credit - atomic $inc
// Each move also writes the ledger row (WalletTransaction) with the balance the atomic update returned.
const Wallet = require('../models/Wallet');
const WalletTransaction = require('../models/WalletTransaction');

// The wallet document of a student, created from the newest ledger row the first time it is needed.
async function ensureWallet(studentId) {
  const existing = await Wallet.findOne({ student: studentId }).lean();
  if (existing) return existing;
  const last = await WalletTransaction.findOne({ student: studentId }).sort({ date: -1, _id: -1 }).lean();
  try {
    return (await Wallet.create({ student: studentId, balance: last ? last.balanceAfter : 0 })).toObject();
  } catch (err) {
    if (err.code === 11000) return Wallet.findOne({ student: studentId }).lean(); // created at the same moment
    throw err;
  }
}

async function getBalance(studentId) {
  return (await ensureWallet(studentId)).balance;
}

// Takes `amount` out of the wallet. Returns the ledger row, or null when the balance is too low
// (nothing is changed in that case).
async function debit(studentId, amount, relatedTo) {
  await ensureWallet(studentId);
  const wallet = await Wallet.findOneAndUpdate(
    { student: studentId, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
    { new: true }
  ).lean();
  if (!wallet) return null;
  try {
    return await WalletTransaction.create({ student: studentId, type: 'payment', amount, relatedTo, balanceAfter: wallet.balance });
  } catch (err) {
    await Wallet.updateOne({ student: studentId }, { $inc: { balance: amount } }); // no ledger row, so give it back
    throw err;
  }
}

// Puts `amount` into the wallet (a refund). Returns the ledger row.
async function credit(studentId, amount, relatedTo) {
  await ensureWallet(studentId);
  const wallet = await Wallet.findOneAndUpdate({ student: studentId }, { $inc: { balance: amount } }, { new: true }).lean();
  try {
    return await WalletTransaction.create({ student: studentId, type: 'refund', amount, relatedTo, balanceAfter: wallet.balance });
  } catch (err) {
    await Wallet.updateOne({ student: studentId }, { $inc: { balance: -amount } });
    throw err;
  }
}

module.exports = { ensureWallet, getBalance, debit, credit };

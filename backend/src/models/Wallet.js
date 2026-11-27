const mongoose = require('mongoose');

// The running balance of one student's wallet (reqs 89, 91, 102). WalletTransaction stays the ledger
// (the history the student sees); this document is the balance that payments debit ATOMICALLY
// ({ balance: { $gte: amount } } + $inc), so two payments at the same moment can never overdraw it.
// Created on first use from the newest ledger row (services/walletService.js).
const walletSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    balance: { type: Number, required: true, min: 0, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Wallet', walletSchema);

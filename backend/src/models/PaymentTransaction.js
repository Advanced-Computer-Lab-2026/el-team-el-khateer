const mongoose = require('mongoose');
const crypto = require('crypto');

// Owner: M8 | Sprint 2 - one payment attempt for an approved extra-hours request (reqs 91, 93, 94, 102).
// The platform never stores card numbers, CVVs or gateway passwords. Only the sandbox session id.
const METHODS = ['wallet', 'gateway'];
const STATUSES = ['pending', 'succeeded', 'failed', 'cancelled'];

const paymentTransactionSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true }, // M2's model
    method: { type: String, enum: METHODS, required: true },
    amount: { type: Number, required: true, min: [0, 'Amount cannot be negative'] },
    currency: { type: String, default: 'EGP' },
    status: { type: String, enum: STATUSES, default: 'pending', required: true },

    // Shown on the paid receipt (req 94).
    reference: { type: String, required: true, unique: true },

    // Req 93: a retry is a new attempt that points back to the failed or cancelled one.
    attempt: { type: Number, default: 1, min: 1 },
    retryOf: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentTransaction' },

    walletTransaction: { type: mongoose.Schema.Types.ObjectId, ref: 'WalletTransaction' }, // wallet payments only
    gatewaySessionId: { type: String }, // sandbox gateway only
    failureReason: { type: String },
    paidAt: { type: Date },

    // Req 102: a paid charge can be refunded to the wallet once.
    refundedAt: { type: Date },
    refundTransaction: { type: mongoose.Schema.Types.ObjectId, ref: 'WalletTransaction' },
  },
  { timestamps: true }
);

// A request can only ever have one successful payment, so nobody can pay twice.
paymentTransactionSchema.index(
  { request: 1 },
  { unique: true, partialFilterExpression: { status: 'succeeded' } }
);
paymentTransactionSchema.index({ student: 1, createdAt: -1 });

paymentTransactionSchema.statics.newReference = function () {
  return `PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};

const PaymentTransaction = mongoose.model('PaymentTransaction', paymentTransactionSchema);
PaymentTransaction.METHODS = METHODS;
PaymentTransaction.STATUSES = STATUSES;

module.exports = PaymentTransaction;
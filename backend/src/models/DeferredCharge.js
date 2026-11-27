const mongoose = require('mongoose');

// Owner: M3 | Sprint 2 - the student chose to add an approved extra-hours amount to the next
// university installment (req 92). Shown in the student's history (req 97) and on the
// deferred-payment confirmation (req 94). It is never charged to the wallet or the gateway.
const STATUSES = ['outstanding', 'cancelled'];

const deferredChargeSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true }, // M2's model
    amount: { type: Number, required: true, min: [0, 'Amount cannot be negative'] },
    currency: { type: String, default: 'EGP' },

    // Req 92/94: the installment this amount is added to, e.g. "Spring 2027 installment".
    installment: { type: String, required: true, trim: true },
    status: { type: String, enum: STATUSES, default: 'outstanding', required: true },
    confirmedAt: { type: Date, default: Date.now }, // req 94: confirmation date

    // Req 102: an unpaid charge can be cancelled (removed from the installment); the record is kept as history.
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancellationReason: { type: String, trim: true },
  },
  { timestamps: true }
);

// A request can only have one outstanding deferred charge, so the amount is never added twice.
deferredChargeSchema.index(
  { request: 1 },
  { unique: true, partialFilterExpression: { status: 'outstanding' } }
);
deferredChargeSchema.index({ student: 1, createdAt: -1 }); // req 97: my history, newest first

const DeferredCharge = mongoose.model('DeferredCharge', deferredChargeSchema);
DeferredCharge.STATUSES = STATUSES;

module.exports = DeferredCharge;
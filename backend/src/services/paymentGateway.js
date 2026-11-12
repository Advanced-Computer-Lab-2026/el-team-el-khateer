const crypto = require('crypto');

// Owner: M8 | Req 91 - SANDBOX payment gateway. No real money moves and no card data is ever
// asked for, received or stored. The student only picks the outcome of the test payment.

// Opens a gateway session for one payment attempt.
exports.createSession = ({ reference, amount, currency }) => ({
  sessionId: `SBX-${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
  reference,
  amount,
  currency,
  sandbox: true,
});

// Turns the sandbox outcome chosen on the page into a payment status.
exports.OUTCOMES = { success: 'succeeded', failure: 'failed', cancel: 'cancelled' };
exports.interpretOutcome = (outcome) => exports.OUTCOMES[outcome] || null;
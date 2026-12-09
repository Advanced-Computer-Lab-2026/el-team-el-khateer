import { useState } from 'react';
import { api } from '../api/client';

// Req 102, step 1: a Coordinator / Administrator cancels an approved extra-hours request (unpaid, paid or
// deferred) with a required reason. Its hours stop counting at once; a paid charge can then be refunded and a
// deferred charge cancelled with RefundCancelButton. The server decides (atomic, role-checked).
export default function CancelRequestButton({ record, onDone }) {
  const cancellable =
    record.requestStatus === 'approved' && ['unpaid', 'paid', 'deferred'].includes(record.requestSettlementStatus);

  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!cancellable) return null;

  async function confirm() {
    if (!reason.trim()) {
      setError('Please write the reason for cancelling this request.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api.post(`/financial-reversals/${encodeURIComponent(record.request)}/cancel-request`, {
        reason: reason.trim(),
      });
      setConfirming(false);
      setReason('');
      onDone(
        result.nextStep === 'refund'
          ? 'Request cancelled. Its extra hours no longer count. You can now refund the paid amount to the wallet.'
          : result.nextStep === 'cancel_deferred_charge'
            ? 'Request cancelled. Its extra hours no longer count. You can now cancel the deferred charge.'
            : 'Request cancelled. Its extra hours no longer count.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ marginTop: '0.5rem' }}>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!confirming && (
        <button type="button" onClick={() => setConfirming(true)}>
          Cancel request
        </button>
      )}
      {confirming && (
        <div style={{ padding: 8, border: '1px solid var(--border-strong)', borderRadius: 8, background: 'var(--card)', maxWidth: 560 }}>
          <p style={{ marginTop: 0 }}>
            <strong>Confirm:</strong> cancel this approved extra-hours request. Its extra hours stop counting for the
            student. This cannot be undone.
          </p>
          <label>
            Reason (required){' '}
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              style={{ width: 320, maxWidth: '100%' }}
            />
          </label>
          <p />
          <button type="button" onClick={confirm} disabled={busy}>
            {busy ? 'Working...' : 'Confirm cancellation'}
          </button>{' '}
          <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
            Back
          </button>
        </div>
      )}
    </section>
  );
}

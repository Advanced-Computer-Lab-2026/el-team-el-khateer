import { useState } from 'react';
import { api } from '../api/client';

// Owner: M8 - req 102: a coordinator / administrator refunds a paid extra-hours charge to the student's
// wallet (once only) or cancels an unpaid deferred charge (the wallet is not credited).
// Both revoke the related extra hours and unapplied schedule additions (done by the backend).
// The backend allows this only for a cancelled request and shows its own message otherwise.
export default function RefundCancelButton({ record, onDone }) {
  const isRefund = record.kind === 'payment' && record.status === 'paid';
  const isCancel = record.kind === 'deferred' && record.status === 'deferred';

  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isRefund && !isCancel) return null;
  // The server only reverses a cancelled request, so the request is cancelled first (CancelRequestButton).
  if (record.requestStatus !== 'cancelled') {
    return <p style={{ marginTop: '0.5rem' }}>To {isRefund ? 'refund this payment' : 'cancel this deferred charge'}, cancel the request first.</p>;
  }

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const path = isRefund ? 'refund' : 'cancel';
      const body = isRefund ? {} : { reason };
      const result = await api.post(`/financial-reversals/${encodeURIComponent(record.request)}/${path}`, body);
      setConfirming(false);
      setReason('');
      onDone(
        isRefund
          ? `Refunded ${result.refunded.amount} ${result.refunded.currency} to the student's wallet. The related extra hours were revoked.`
          : `Deferred charge cancelled and removed from ${result.cancelled.installment}. Nothing was credited to the wallet. The related extra hours were revoked.`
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
          {isRefund ? 'Refund to wallet' : 'Cancel deferred charge'}
        </button>
      )}

      {confirming && (
        <div style={{ padding: 8, border: '1px solid var(--border-strong)', borderRadius: 8, background: 'var(--card)', maxWidth: 560 }}>
          {isRefund ? (
            <p style={{ marginTop: 0 }}>
              <strong>Confirm:</strong> refund {record.amount} {record.currency} to the student's wallet. A charge
              cannot be refunded twice. The related extra hours and any unapplied schedule additions will be revoked.
            </p>
          ) : (
            <>
              <p style={{ marginTop: 0 }}>
                <strong>Confirm:</strong> remove {record.amount} {record.currency} from the student's next installment.
                The wallet is not credited. The related extra hours and any unapplied schedule additions will be
                revoked.
              </p>
              <label>
                Reason (optional){' '}
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={500}
                  style={{ width: 320, maxWidth: '100%' }}
                />
              </label>
              <p />
            </>
          )}
          <button type="button" onClick={confirm} disabled={busy}>
            {busy ? 'Working...' : 'Confirm'}
          </button>{' '}
          <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
            Back
          </button>
        </div>
      )}
    </section>
  );
}
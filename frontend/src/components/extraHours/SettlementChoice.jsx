import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { egp } from './extraHoursLabels'; // M2's shared helper

// Owner: M3 - requirement 90: the advising student chooses to pay an approved extra-hours request now
// or to add its amount to the next university installment. The request stays "Awaiting Payment Choice"
// until one option is confirmed (paying: M8, req 91 - next installment: req 92 below).
// Requirement 92: the student confirms adding the amount to the next installment.
export default function SettlementChoice({ request, onChanged }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Req 92: once deferred, say what happened (the status line above already says "Deferred to Next Installment").
  if (request.status === 'approved' && request.settlementStatus === 'deferred') {
    return (
      <p style={{ marginTop: '0.5rem' }}>
        {egp(request.total)} will be added to your <strong>{request.nextInstallment}</strong>. Your extra hours are
        active.
      </p>
    );
  }

  // Only an approved request that is not settled yet can be settled.
  if (request.status !== 'approved' || request.settlementStatus !== 'unpaid') return null;

  // Req 90: save the choice (nothing is confirmed yet).
  async function choose(option) {
    setError('');
    setBusy(true);
    try {
      const data = await api.patch(`/extra-hours-student/${request._id}/settlement-option`, { option });
      onChanged(data.request);
      if (option === 'pay_now') navigate(`/pay-extra-hours/${request._id}`); // M8's payment page (req 91)
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Req 92: confirm the next installment (creates the deferred charge and activates the hours).
  async function confirmDeferral() {
    setError('');
    setBusy(true);
    try {
      const data = await api.post(`/extra-hours-student/${request._id}/defer`);
      onChanged(data.request);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const chosen = request.settlementOption;

  return (
    <section style={{ marginTop: '0.5rem' }}>
      <h4>How do you want to settle {egp(request.total)}?</h4>
      {!chosen && <p>Choose one option. The request stays &quot;Awaiting Payment Choice&quot; until it is confirmed.</p>}
      {chosen === 'pay_now' && (
        <p>
          You chose <strong>Pay now</strong>. It is not paid yet.
        </p>
      )}

      {chosen === 'defer' ? (
        // Req 92: in-page confirmation (no browser pop-up).
        <div style={{ padding: 8, border: '1px solid var(--border-strong)', borderRadius: 8, background: 'var(--card)', maxWidth: 560 }}>
          <p style={{ marginTop: 0 }}>
            <strong>Confirm:</strong> {egp(request.total)} will be added to your{' '}
            <strong>{request.nextInstallment}</strong>. Your extra hours become active immediately. Nothing is charged
            now.
          </p>
          {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
          <button type="button" onClick={confirmDeferral} disabled={busy}>
            {busy ? 'Confirming...' : 'Confirm'}
          </button>{' '}
          <button type="button" onClick={() => choose('pay_now')} disabled={busy}>
            Pay now instead
          </button>
        </div>
      ) : (
        <>
          {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
          <button type="button" onClick={() => choose('pay_now')} disabled={busy}>
            {chosen === 'pay_now' ? 'Continue to payment' : 'Pay now'}
          </button>{' '}
          <button type="button" onClick={() => choose('defer')} disabled={busy}>
            Add to my next installment
          </button>
        </>
      )}
    </section>
  );
}
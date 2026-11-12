import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { egp } from './extraHoursLabels'; // M2's shared helper

// Owner: M3 - requirement 90: the advising student chooses to pay an approved extra-hours request now
// or to add its amount to the next university installment. The request stays "Awaiting Payment Choice"
// until one option is confirmed (paying: M8, req 91 - next installment: req 92).
export default function SettlementChoice({ request, onChanged }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Only an approved request that is not settled yet can be settled.
  if (request.status !== 'approved' || request.settlementStatus !== 'unpaid') return null;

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

  const chosen = request.settlementOption;

  return (
    <section style={{ marginTop: '1rem' }}>
      <h4>How do you want to settle {egp(request.total)}?</h4>
      {!chosen && <p>Choose one option. The request stays &quot;Awaiting Payment Choice&quot; until it is confirmed.</p>}
      {chosen === 'pay_now' && (
        <p>
          You chose <strong>Pay now</strong>. It is not paid yet.
        </p>
      )}
      {chosen === 'defer' && (
        <p>
          You chose <strong>Add to my next installment</strong>. It is not confirmed yet.
        </p>
      )}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}

      <button type="button" onClick={() => choose('pay_now')} disabled={busy}>
        {chosen === 'pay_now' ? 'Continue to payment' : 'Pay now'}
      </button>{' '}
      <button type="button" onClick={() => choose('defer')} disabled={busy || chosen === 'defer'}>
        Add to my next installment
      </button>
    </section>
  );
}
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import { egp, formatDate } from '../components/extraHours/extraHoursLabels'; // M2's helpers

// Owner: M8 - req 91: pay an approved extra-hours request by wallet or the sandbox gateway.
// The sandbox never asks for card details: the student only picks the test outcome.

export default function PayExtraHours() {
  const { requestId } = useParams();
  const [info, setInfo] = useState(null);
  const [session, setSession] = useState(null); // open sandbox gateway attempt
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function load() {
    return api
      .get(`/extra-hours-payments/${requestId}`)
      .then(setInfo)
      .catch((err) => setError(err.message));
  }
  useEffect(() => {
    load();
  }, [requestId]);

  async function run(action, successText) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await action();
      if (successText) setMessage(successText(result));
    } catch (err) {
      setError(err.message);
    } finally {
      await load();
      setBusy(false);
    }
  }

  const payWallet = () =>
    run(
      () => api.post(`/extra-hours-payments/${requestId}/wallet`, {}),
      (r) => `Paid from your wallet. Reference ${r.transaction.reference}`
    );

  const startGateway = () =>
    run(async () => {
      const r = await api.post(`/extra-hours-payments/${requestId}/gateway`, {});
      setSession(r);
    });

  const finishGateway = (outcome) =>
    run(
      async () => {
        const r = await api.post(`/extra-hours-payments/transactions/${session.transaction._id}/gateway/complete`, { outcome });
        setSession(null);
        return r;
      },
      (r) =>
        r.transaction.status === 'succeeded'
          ? `Payment succeeded. Reference ${r.transaction.reference}`
          : `Payment ${r.transaction.status}. You can try again.`
    );

  if (error && !info) return <p role="alert" style={{ color: '#b42318' }}>{error}</p>;
  if (!info) return <p>Loading...</p>;

  const { request } = info;
  const enough = info.walletBalance >= request.total;

  return (
    <div>
      <h2>Pay extra hours</h2>
      <p>
        {request.hours} extra hour(s) for{' '}
        {request.term ? `${request.term.season} ${request.term.academicYear}` : 'this term'}
      </p>
      <p><strong>Amount to pay:</strong> {egp(request.total)}</p>
      <p><strong>Wallet balance:</strong> {egp(info.walletBalance)}</p>

      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p role="status" style={{ color: '#067647' }}>{message}</p>}

      {!info.payable && <p>{info.reason}</p>}

      {info.payable && !session && (
        <div>
          <button type="button" onClick={payWallet} disabled={busy || !enough}>
            Pay with wallet
          </button>
          {!enough && <span> Your wallet balance is not enough.</span>}{' '}
          <button type="button" onClick={startGateway} disabled={busy}>
            Pay with payment gateway (sandbox)
          </button>
        </div>
      )}

      {info.payable && session && (
        <div>
          <h3>Sandbox payment gateway</h3>
          <p>Test payment only. No card details are needed and no real money moves.</p>
          <p>Session: {session.session.sessionId}</p>
          <button type="button" onClick={() => finishGateway('success')} disabled={busy}>Simulate success</button>{' '}
          <button type="button" onClick={() => finishGateway('failure')} disabled={busy}>Simulate failure</button>{' '}
          <button type="button" onClick={() => finishGateway('cancel')} disabled={busy}>Cancel</button>
        </div>
      )}

      {info.attempts.length > 0 && (
        <>
          <h3>Payment attempts</h3>
          <table>
            <thead>
              <tr><th>#</th><th>Date</th><th>Method</th><th>Amount</th><th>Status</th><th>Reference</th></tr>
            </thead>
            <tbody>
              {info.attempts.map((a) => (
                <tr key={a._id}>
                  <td>{a.attempt}</td>
                  <td>{formatDate(a.createdAt)}</td>
                  <td>{a.method === 'wallet' ? 'Wallet' : 'Gateway'}</td>
                  <td>{egp(a.amount)}</td>
                  <td>{a.status}{a.failureReason ? ` (${a.failureReason})` : ''}</td>
                  <td>{a.reference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
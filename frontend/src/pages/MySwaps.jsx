import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import { MUTED, RED, cell, table } from '../components/schedule/styles';

// Owner: M9 - requirements 38, 39: my swap requests with their status, and withdrawing an Open one.
export default function MySwaps() {
  const { user } = useAuth();
  const isNormal = user && user.studentType === 'normal';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(null); // the request waiting for confirmation
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const load = () =>
    api
      .get('/swaps/me')
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((err) => setError(err.message));

  useEffect(() => {
    if (isNormal) load();
  }, [isNormal]);

  if (!isNormal) {
    return (
      <div>
        <h1>My swaps</h1>
        <p>Group swapping is only available to normal students.</p>
      </div>
    );
  }

  const closeModal = () => {
    if (busy) return;
    setConfirming(null);
    setModalError('');
  };

  const withdraw = async () => {
    setBusy(true);
    setModalError('');
    try {
      await api.patch(`/swaps/${confirming.swapId}/withdraw`);
      setConfirming(null);
      await load();
    } catch (err) {
      setModalError(err.message);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const formatDate = (d) => (d ? new Date(d).toLocaleString() : '-');

  return (
    <div>
      <h1>My swaps</h1>
      {error && <p style={{ color: RED }}>{error}</p>}
      {!data && !error && <p>Loading requests...</p>}

      {data && data.requests.length === 0 && <p>You have not made any swap requests.</p>}

      {data && data.requests.length > 0 && (
        <div style={{ overflowX: 'auto', maxWidth: 1240 }}>
          <table style={table}>
            <thead>
              <tr>
                <th style={cell}>Term</th>
                <th style={cell}>My group</th>
                <th style={cell}>Wanted groups</th>
                <th style={cell}>Status</th>
                <th style={cell}>Created</th>
                <th style={cell} />
              </tr>
            </thead>
            <tbody>
              {data.requests.map((r) => (
                <tr key={r.swapId}>
                  <td style={cell}>{r.term}</td>
                  <td style={cell}>Group {r.currentGroup ?? '-'}</td>
                  <td style={cell}>{r.desiredGroups.map((g) => `Group ${g}`).join(', ')}</td>
                  <td style={cell}>
                    <strong>{r.status}</strong>
                    {r.chainSize && <span style={{ color: MUTED }}> · chain of {r.chainSize}</span>}
                  </td>
                  <td style={{ ...cell, color: MUTED }}>{formatDate(r.createdAt)}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>
                    {r.status === 'Open' && <button onClick={() => setConfirming(r)}>Withdraw</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirming && (
        <Modal title="Withdraw swap request" onClose={closeModal} width={440}>
          <p style={{ marginTop: 0 }}>
            Withdraw your request to move from Group {confirming.currentGroup} to{' '}
            {confirming.desiredGroups.map((g) => `Group ${g}`).join(', ')}?
          </p>
          <p style={{ color: MUTED }}>Other students will no longer be able to complete it.</p>
          {modalError && <p style={{ color: RED }}>{modalError}</p>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={closeModal} disabled={busy}>Cancel</button>
            <button onClick={withdraw} disabled={busy}>{busy ? 'Withdrawing...' : 'Yes, withdraw'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
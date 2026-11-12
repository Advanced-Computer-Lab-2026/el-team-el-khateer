import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { MUTED, RED, cell, table } from '../components/schedule/styles';

// Owner: M9 - requirements 38, 39: my swap requests with their status, and withdrawing an Open one.
export default function MySwaps() {
  const { user } = useAuth();
  const isNormal = user && user.studentType === 'normal';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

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

  const withdraw = async (swapId) => {
    if (!window.confirm('Withdraw this swap request?')) return;
    setBusyId(swapId);
    try {
      await api.patch(`/swaps/${swapId}/withdraw`);
      await load();
    } catch (err) {
      setError(err.message);
      await load();
    } finally {
      setBusyId(null);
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
        <div style={{ overflowX: 'auto', maxWidth: 900 }}>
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
                  <td style={cell}><strong>{r.status}</strong></td>
                  <td style={{ ...cell, color: MUTED }}>{formatDate(r.createdAt)}</td>
                  <td style={{ ...cell, textAlign: 'right' }}>
                    {r.status === 'Open' && (
                      <button onClick={() => withdraw(r.swapId)} disabled={busyId === r.swapId}>
                        Withdraw
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
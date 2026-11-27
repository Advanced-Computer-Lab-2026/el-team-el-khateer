import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import WeeklyCalendar from '../components/schedule/WeeklyCalendar';
import { MUTED, RED, cell, table } from '../components/schedule/styles';

// Owner: M9 - requirements 36, 37: open swap requests I am eligible to complete (the requester's
// identity is never shown), their timetable, and completing one.
export default function OpenSwaps() {
  const { user } = useAuth();
  const isNormal = user && user.studentType === 'normal';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [viewing, setViewing] = useState(null); // request whose timetable is shown
  const [confirming, setConfirming] = useState(null); // request waiting for confirmation
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const load = () =>
    api
      .get('/swaps/open')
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
        <h1>Open swaps</h1>
        <p>Group swapping is only available to normal students.</p>
      </div>
    );
  }

  const closeConfirm = () => {
    if (busy) return;
    setConfirming(null);
    setModalError('');
  };

  const complete = async () => {
    setBusy(true);
    setModalError('');
    try {
      await api.patch(`/swaps/${confirming.swapId}/complete`);
      setConfirming(null);
      setSuccessMsg('Swap completed. Your schedule has been updated.');
      await load();
    } catch (err) {
      setModalError(err.message);
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h1>Open swaps</h1>
      {error && <p style={{ color: RED }}>{error}</p>}
      {!data && !error && <p>Loading open swaps...</p>}

      {successMsg && (
        <p style={{ background: '#d4edda', color: '#155724', padding: 10, borderRadius: 4 }}>{successMsg}</p>
      )}

      {data && (
        <>
          <p style={{ color: MUTED }}>
            {data.term} · Students in other groups who want to move into your group and take the same courses as you.
          </p>

          {data.requests.length === 0 ? (
            <p>There are no open swap requests you can complete.</p>
          ) : (
            <div style={{ overflowX: 'auto', maxWidth: 1240 }}>
              <table style={table}>
                <thead>
                  <tr>
                    <th style={cell}>Requester's group</th>
                    <th style={cell}>Wanted groups</th>
                    <th style={cell} />
                  </tr>
                </thead>
                <tbody>
                  {data.requests.map((r) => (
                    <tr key={r.swapId}>
                      <td style={cell}><strong>Group {r.currentGroup}</strong></td>
                      <td style={cell}>{r.desiredGroups.map((g) => `Group ${g}`).join(', ')}</td>
                      <td style={{ ...cell, textAlign: 'right' }}>
                        <button onClick={() => setViewing(r)}>View timetable</button>{' '}
                        <button onClick={() => setConfirming(r)}>Complete swap</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {viewing && (
        <Modal
          title={`Group ${viewing.currentGroup} timetable`}
          onClose={() => setViewing(null)}
          width={1100}
          footer={
            <>
              <button onClick={() => setViewing(null)}>Close</button>
              <button
                onClick={() => {
                  setConfirming(viewing);
                  setViewing(null);
                }}
              >
                Complete swap
              </button>
            </>
          }
        >
          <p style={{ margin: '0 0 12px', color: MUTED }}>{data.term}</p>
          <WeeklyCalendar timeSlots={data.timeSlots} days={viewing.days} />
        </Modal>
      )}

      {confirming && (
        <Modal
          title="Complete swap"
          onClose={closeConfirm}
          width={440}
          footer={
            <>
              <button onClick={closeConfirm} disabled={busy}>Cancel</button>
              <button onClick={complete} disabled={busy}>{busy ? 'Completing...' : 'Yes, swap'}</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            You will move into <strong>Group {confirming.currentGroup}</strong>, and the requester will move into your
            current group.
          </p>
          <p style={{ color: MUTED }}>
            Your whole schedule is exchanged, and any swap request you have open will be withdrawn.
          </p>
          {modalError && <p style={{ color: RED }}>{modalError}</p>}
        </Modal>
      )}
    </div>
  );
}

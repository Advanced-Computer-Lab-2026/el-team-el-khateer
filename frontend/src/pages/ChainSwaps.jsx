import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import WeeklyCalendar from '../components/schedule/WeeklyCalendar';
import { MUTED, RED, cell, table } from '../components/schedule/styles';

// Owner: M9 - chain swaps ("double switching"): loops of 3-4 students that include my open swap request.
// Everyone moves one step around the loop at once. The other students stay anonymous: only their groups
// and the timetable I would receive are shown.
const loopText = (groups) => [...groups, groups[0]].map((g) => `Group ${g}`).join(' → ');

export default function ChainSwaps() {
  const { user } = useAuth();
  const isNormal = user && user.studentType === 'normal';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [viewing, setViewing] = useState(null); // chain whose new timetable is shown
  const [confirming, setConfirming] = useState(null); // chain waiting for confirmation
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const load = () =>
    api
      .get('/swaps/chains')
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
        <h1>Chain swaps</h1>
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
      const res = await api.post('/swaps/chains', { swapIds: confirming.swapIds });
      setConfirming(null);
      setSuccessMsg(`Chain swap completed. You are now in Group ${res.newGroup ?? confirming.newGroup}.`);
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
      <h1>Chain swaps</h1>
      {error && <p style={{ color: RED }}>{error}</p>}
      {!data && !error && <p>Loading chain swaps...</p>}

      {successMsg && (
        <p style={{ background: '#d4edda', color: '#155724', padding: 10, borderRadius: 4 }}>{successMsg}</p>
      )}

      {data && (
        <>
          <p style={{ color: MUTED }}>
            {data.term} · When no one wants your group directly, 3 or 4 students with open requests can each move one
            step around a loop, so everyone gets a group they asked for.
          </p>

          {!data.hasOpenRequest ? (
            <p>Make a swap request first. Chains are only built from open swap requests.</p>
          ) : data.chains.length === 0 ? (
            <p>There is no chain swap for your request right now.</p>
          ) : (
            <div style={{ overflowX: 'auto', maxWidth: 1240 }}>
              <table style={table}>
                <thead>
                  <tr>
                    <th style={cell}>Students</th>
                    <th style={cell}>Loop</th>
                    <th style={cell}>You move to</th>
                    <th style={cell} />
                  </tr>
                </thead>
                <tbody>
                  {data.chains.map((c) => (
                    <tr key={c.swapIds.join('-')}>
                      <td style={cell}>{c.size}</td>
                      <td style={cell}>{loopText(c.groups)}</td>
                      <td style={cell}><strong>Group {c.newGroup}</strong></td>
                      <td style={{ ...cell, textAlign: 'right' }}>
                        <button onClick={() => setViewing(c)}>View timetable</button>{' '}
                        <button onClick={() => setConfirming(c)}>Complete chain</button>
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
          title={`Group ${viewing.newGroup} timetable`}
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
                Complete chain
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
          title="Complete chain swap"
          onClose={closeConfirm}
          width={480}
          footer={
            <>
              <button onClick={closeConfirm} disabled={busy}>Cancel</button>
              <button onClick={complete} disabled={busy}>{busy ? 'Completing...' : 'Yes, swap'}</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            {confirming.size} students move one step around this loop at the same time:
          </p>
          <ul style={{ marginTop: 0 }}>
            {confirming.groups.map((g, i) => {
              const to = confirming.groups[(i + 1) % confirming.groups.length];
              return (
                <li key={g}>
                  {i === 0 ? <strong>You</strong> : 'A student'} in Group {g} → Group {to}
                </li>
              );
            })}
          </ul>
          <p style={{ color: MUTED }}>
            Your whole schedule is replaced by Group {confirming.newGroup}'s. Either everyone moves or no one does, and
            every request in the chain is closed.
          </p>
          {modalError && <p style={{ color: RED }}>{modalError}</p>}
        </Modal>
      )}
    </div>
  );
}

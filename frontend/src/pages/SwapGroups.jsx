import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import WeeklyCalendar from '../components/schedule/WeeklyCalendar';
import ViewScheduleConfirmation from '../components/schedule/ViewScheduleConfirmation';
import { cell, table, MUTED, RED } from '../components/schedule/styles';

// Owner: M9 - requirements 34 and 35 on one page.
// 34: a normal student views the schedules of groups they could swap to (same major, semester and courses).
// 35: from the same list, they tick one or more groups and submit a swap request. The current group
//     and schedule are filled in by the server.
export default function SwapGroups() {
  const { user } = useAuth();
  const isNormal = user && user.studentType === 'normal';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null); // group waiting for "View schedule?" confirmation
  const [open, setOpen] = useState(null); // group whose schedule is shown
  const [selected, setSelected] = useState([]); // groupIds the student wants to move to
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);

  useEffect(() => {
    if (!isNormal) return; // only normal students have groups
    api
      .get('/schedule/me/swappable-groups')
      .then(setData)
      .catch((err) => setError(err.message));
  }, [isNormal]);

  if (!isNormal) {
    return (
      <div>
        <h1>Swap groups</h1>
        <p>Group swapping is only available to normal students.</p>
      </div>
    );
  }

  const groupName = (g) => `Group ${g.groupNumber ?? '-'}`;

  const toggle = (groupId) => {
    setSelected((prev) => (prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]));
  };

  const submit = async () => {
    setSubmitError('');
    setSubmitting(true);
    try {
      await api.post('/swaps', { desiredGroups: selected });
      setCreated(true);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h1>Swap groups</h1>
      {error && <p style={{ color: RED }}>{error}</p>}
      {!error && !data && <p>Loading groups...</p>}
      {data && (
        <>
          <p style={{ color: MUTED }}>
            {data.term}
            {data.myGroup && ` · Your group: ${data.myGroup}`} · Groups in your major and semester that take the same
            courses as you.
          </p>

          {created && (
            <p style={{ background: '#d4edda', color: '#155724', padding: 10, borderRadius: 4 }}>
              Your swap request was created. Other students in the groups you chose can now complete it.{' '}
              <Link to="/my-swaps">See my swaps</Link>
            </p>
          )}

          {data.groups.length === 0 ? (
            <p>There are no other groups with the same courses as yours, so there is nothing to swap with.</p>
          ) : (
            <>
              {!created && <p>To ask for a swap, tick the group(s) you would move to, then submit your request.</p>}
              <div style={{ overflowX: 'auto', maxWidth: 560 }}>
                <table style={table}>
                  <thead>
                    <tr>
                      <th style={cell} />
                      <th style={cell}>Group</th>
                      <th style={cell} />
                    </tr>
                  </thead>
                  <tbody>
                    {data.groups.map((g) => (
                      <tr key={g.groupId}>
                        <td style={cell}>
                          <input
                            type="checkbox"
                            id={`g-${g.groupId}`}
                            checked={selected.includes(g.groupId)}
                            disabled={created}
                            onChange={() => toggle(g.groupId)}
                          />
                        </td>
                        <td style={cell}>
                          <label htmlFor={`g-${g.groupId}`}>
                            <strong>{groupName(g)}</strong>
                          </label>
                        </td>
                        <td style={{ ...cell, textAlign: 'right' }}>
                          <button onClick={() => setPending(g)}>View schedule</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {submitError && <p style={{ color: RED }}>{submitError}</p>}
              {!created && (
                <p>
                  <button onClick={submit} disabled={selected.length === 0 || submitting}>
                    {submitting ? 'Submitting...' : 'Submit swap request'}
                  </button>
                </p>
              )}
            </>
          )}
        </>
      )}

      {pending && (
        <ViewScheduleConfirmation
          name={groupName(pending)}
          onCancel={() => setPending(null)}
          onView={() => {
            setOpen(pending);
            setPending(null);
          }}
        />
      )}

      {open && (
        <Modal title={`${groupName(open)} schedule`} onClose={() => setOpen(null)} width={1100}>
          <p style={{ margin: '0 0 12px', color: MUTED }}>{data.term}</p>
          <WeeklyCalendar timeSlots={data.timeSlots} days={open.days} />
        </Modal>
      )}
    </div>
  );
}
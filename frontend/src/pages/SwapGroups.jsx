import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import WeeklyCalendar from '../components/schedule/WeeklyCalendar';
import ViewScheduleConfirmation from '../components/schedule/ViewScheduleConfirmation';
import { cell, table, MUTED } from '../components/schedule/styles';

// Owner: M9 - requirement 34: a normal student views the schedules of groups they could swap to
// (same major, semester and courses).
export default function SwapGroups() {
  const { user } = useAuth();
  const isNormal = user && user.studentType === 'normal';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null); // group waiting for "View schedule?" confirmation
  const [open, setOpen] = useState(null); // group whose schedule is shown

  useEffect(() => {
    if (!isNormal) return; // the menu item is shown to all students, but only normal students have groups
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

  return (
    <div>
      <h1>Swap groups</h1>
      {error && <p>{error}</p>}
      {!error && !data && <p>Loading groups...</p>}
      {data && (
        <>
          <p style={{ color: MUTED }}>
            {data.term}
            {data.myGroup && ` · Your group: ${data.myGroup}`} · Groups in your major and semester that take the same
            courses as you.
          </p>
          {data.groups.length === 0 ? (
            <p>There are no other groups with the same courses as yours.</p>
          ) : (
            <div style={{ overflowX: 'auto', maxWidth: 480 }}>
              <table style={table}>
                <thead>
                  <tr>
                    <th style={cell}>Group</th>
                    <th style={cell} />
                  </tr>
                </thead>
                <tbody>
                  {data.groups.map((g) => (
                    <tr key={g.groupId}>
                      <td style={cell}><strong>{groupName(g)}</strong></td>
                      <td style={{ ...cell, textAlign: 'right' }}>
                        <button onClick={() => setPending(g)}>View schedule</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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

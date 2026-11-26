import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { MUTED, RED, cell, table } from '../components/schedule/styles';
import WeeklyCalendar from '../components/schedule/WeeklyCalendar';

// Owner: M9 - requirement 35: a normal student asks to swap their group for one of several
// desired groups. The current group and schedule are filled in by the server.
export default function SwapRequest() {
  const { user } = useAuth();
  const isNormal = user && user.studentType === 'normal';

  const [data, setData] = useState(null);
  const [selected, setSelected] = useState([]); // groupIds the student wants
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);

  useEffect(() => {
    if (!isNormal) return;
    api
      .get('/schedule/me/swappable-groups')
      .then(setData)
      .catch((err) => setLoadError(err.message));
  }, [isNormal]);

  if (!isNormal) {
    return (
      <div>
        <h1>Swap request</h1>
        <p>Group swapping is only available to normal students.</p>
      </div>
    );
  }

  const groupName = (g) => `Group ${g.groupNumber ?? '-'}`;

  const toggle = (groupId) => {
    setSelected((prev) => (prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]));
  };

  const submit = async () => {
    setError('');
    setSubmitting(true);
    try {
      await api.post('/swaps', { desiredGroups: selected });
      setCreated(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <h1>Swap request</h1>
      {loadError && <p style={{ color: RED }}>{loadError}</p>}
      {!loadError && !data && <p>Loading groups...</p>}

      {data && (
        <>
          <p style={{ color: MUTED }}>
            {data.term}
            {data.myGroup && ` · Your current group: ${data.myGroup}`}
          </p>

          <h2>Your current schedule</h2>
          <p style={{ color: MUTED }}>Filled in from your processed schedule. You cannot edit it here.</p>
          <WeeklyCalendar timeSlots={data.timeSlots} days={data.mySchedule || []} />

          {created ? (
            <p>Your swap request was created. Other students in the groups you chose can now complete it.</p>
          ) : data.groups.length === 0 ? (
            <p>There are no other groups with the same courses as yours, so there is nothing to swap with.</p>
          ) : (
            <>
              <p>Choose the group(s) you would move to:</p>
              <div style={{ overflowX: 'auto', maxWidth: 480 }}>
                <table style={table}>
                  <thead>
                    <tr>
                      <th style={cell} />
                      <th style={cell}>Group</th>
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
                            onChange={() => toggle(g.groupId)}
                          />
                        </td>
                        <td style={cell}>
                          <label htmlFor={`g-${g.groupId}`}>
                            <strong>{groupName(g)}</strong>
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {error && <p style={{ color: RED }}>{error}</p>}
              <p>
                <button onClick={submit} disabled={selected.length === 0 || submitting}>
                  {submitting ? 'Submitting...' : 'Submit swap request'}
                </button>
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
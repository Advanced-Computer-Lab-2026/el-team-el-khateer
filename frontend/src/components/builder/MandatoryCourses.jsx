import { useEffect, useState } from 'react';
import { api } from '../../api/client';

// Owner: M10 | Req 63 - select the mandatory courses to include in the draft.
// Mandatory courses are selected before other courses and use up the student's credit hours.
// If they use all of the allowed hours, no other course can be added without approved extra hours.
export default function MandatoryCourses({ session, onChange }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [data, setData] = useState(null); // { candidates, hours, status, version }
  const [checked, setChecked] = useState(new Set());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function apply(result) {
    setData(result);
    setChecked(new Set(result.candidates.filter((c) => c.selected).map((c) => c._id)));
  }

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    api
      .get(`/mandatory-courses/${encodeURIComponent(scheduleId)}`)
      .then((result) => !cancelled && apply(result))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version]);

  if (!scheduleId) return null;

  if (!data) {
    return (
      <section>
        <h2>Mandatory courses</h2>
        {error ? <p role="alert" style={{ color: '#b42318' }}>{error}</p> : <p>Loading mandatory courses...</p>}
      </section>
    );
  }

  const { candidates, hours } = data;
  const editable = data.status === 'draft';
  const byId = new Map(candidates.map((c) => [c._id, c]));
  const mandatoryHours = [...checked].reduce((sum, id) => sum + (byId.get(id)?.creditHours || 0), 0);
  // Non-mandatory courses already on the draft that are not being turned into mandatory ones.
  const otherHours = hours.other - candidates
    .filter((c) => checked.has(c._id) && !c.selected && session.schedule.courses?.some(
      (e) => String(e.course?._id || e.course) === c._id && !e.mandatory
    ))
    .reduce((sum, c) => sum + c.creditHours, 0);
  const plannedTotal = mandatoryHours + otherHours;
  const remaining = hours.limit - plannedTotal;
  const changed =
    checked.size !== candidates.filter((c) => c.selected).length ||
    candidates.some((c) => c.selected !== checked.has(c._id));

  function toggle(course) {
    setMessage('');
    setError('');
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(course._id)) next.delete(course._id);
      else next.add(course._id);
      return next;
    });
  }

  async function handleSave() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const result = await api.put(`/mandatory-courses/${encodeURIComponent(scheduleId)}`, {
        courseIds: [...checked],
        version,
      });
      apply({ ...data, candidates: result.candidates, hours: result.hours, version: result.schedule.version });
      setMessage(result.message);
      if (onChange) onChange({ ...session, schedule: result.schedule });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2>Mandatory courses</h2>
      <p>
        <small>
          Failed and unattended courses are mandatory. Select them before adding other courses; they use up the
          student&apos;s credit hours first.
        </small>
      </p>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {message && <p style={{ color: 'green' }}>{message}</p>}

      <p>
        <strong>Allowed:</strong> {hours.allowed} | <strong>Extra:</strong> {hours.extra} |{' '}
        <strong>Mandatory:</strong> {mandatoryHours} | <strong>Selected (all):</strong> {plannedTotal} |{' '}
        <strong>Remaining:</strong>{' '}
        <span style={{ color: remaining < 0 ? '#b42318' : undefined }}>{remaining}</span>
      </p>

      {candidates.length === 0 ? (
        <p>This student has no mandatory courses.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Select</th>
              <th>Course</th>
              <th>Name</th>
              <th>Reason</th>
              <th>Credit hours</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((c) => {
              const isChecked = checked.has(c._id);
              const wouldExceed = !isChecked && plannedTotal + c.creditHours > hours.limit;
              const disabled = !editable || busy || !c.selectable || wouldExceed;
              return (
                <tr key={c._id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={disabled}
                      onChange={() => toggle(c)}
                      aria-label={`Select ${c.code}`}
                    />
                  </td>
                  <td>{c.code}</td>
                  <td>{c.name}</td>
                  <td>{c.reason === 'failed' ? 'Failed' : 'Unattended'}</td>
                  <td>{c.creditHours}</td>
                  <td>
                    <small>
                      {!c.selectable
                        ? c.notSelectableReason
                        : wouldExceed
                          ? 'Not enough hours left'
                          : ''}
                    </small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {remaining <= 0 && (
        <p style={{ color: '#b54708' }}>
          All allowed hours are used. No other course can be added without approved extra hours.
        </p>
      )}

      {editable ? (
        <p>
          <button type="button" onClick={handleSave} disabled={busy || !changed}>
            Save mandatory courses
          </button>
        </p>
      ) : (
        <p><small>This schedule is {data.status}; reopen it to change the mandatory courses.</small></p>
      )}
    </section>
  );
}

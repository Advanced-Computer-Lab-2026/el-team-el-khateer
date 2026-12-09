import { useEffect, useState } from 'react';
import { api } from '../../api/client';

// Same table look as SlotList / Courses, same badge look as ScheduleStatus / Offerings.
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign: 'top' };
const panel = { background: 'var(--card)', padding: 10, borderRadius: 6, marginBottom: 8 };
const GREEN = { background: '#d1fadf', color: '#067647' };
const RED = { background: '#fee4e2', color: '#b42318' };
const GREY = { background: 'var(--chip)', color: 'var(--ink-2)' };

// The 7 checks of req 79, in the order the server sorts them.
const CHECKS = [
  ['missing_mandatory_course', 'Mandatory courses'],
  ['missing_required_slot', 'Required slots'],
  ['unmet_prerequisite', 'Prerequisites'],
  ['unpublished_offering', 'Published offerings'],
  ['timetable_clash', 'Timetable clashes'],
  ['capacity', 'Capacity'],
  ['credit_hours', 'Credit hours'],
];
const CHECK_LABELS = Object.fromEntries(CHECKS);

function Badge({ colors, children }) {
  return (
    <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, whiteSpace: 'nowrap', ...colors }}>
      {children}
    </span>
  );
}

// Owner: M6 | Req 79 - every validation issue of the draft, shown before it is processed.
export default function ValidationPanel({ session }) {
  const scheduleId = session?.schedule?._id;
  const version = session?.schedule?.version;
  const [result, setResult] = useState(null); // { valid, issueCount, issues, hours }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!scheduleId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .get(`/schedule-validation/${encodeURIComponent(scheduleId)}`)
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [scheduleId, version, reloadKey]);

  if (!scheduleId) return null;

  const issues = result?.issues || [];
  const hours = result?.hours;
  const countByCheck = issues.reduce((acc, i) => ({ ...acc, [i.check]: (acc[i.check] || 0) + 1 }), {});
  const allowedTotal = hours ? hours.allowed + hours.extra : 0;

  return (
    <section>
      <h2>Validation</h2>
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}

      <div style={panel}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {loading && !result && <span>Checking the draft...</span>}
            {result && (result.valid ? (
              <>
                <Badge colors={GREEN}>Valid</Badge>
                <span>No issues found. The draft is ready to be processed.</span>
              </>
            ) : (
              <>
                <Badge colors={RED}>{result.issueCount} issue{result.issueCount === 1 ? '' : 's'}</Badge>
                <span>Fix these before processing the schedule.</span>
              </>
            ))}
          </div>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
            {loading ? 'Checking...' : 'Check again'}
          </button>
        </div>

        {result && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {CHECKS.map(([key, label]) => {
              const count = countByCheck[key] || 0;
              return (
                <Badge key={key} colors={count ? RED : GREEN}>
                  {count ? `✕ ${label} (${count})` : `✓ ${label}`}
                </Badge>
              );
            })}
          </div>
        )}

        {hours && (
          <p style={{ fontSize: 14, margin: '12px 0 0' }}>
            Credit hours: <strong>{hours.selected}</strong> selected of <strong>{allowedTotal}</strong> allowed
            {hours.extra ? ` (${hours.allowed} + ${hours.extra} approved extra)` : ''}
            {' '}
            <Badge colors={hours.overBy ? RED : GREY}>
              {hours.overBy ? `${hours.overBy} over` : `${hours.remaining} remaining`}
            </Badge>
          </p>
        )}

        {issues.length > 0 && (
          <div style={{ overflowX: 'auto', marginTop: 6 }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  {['Check', 'Course', 'Issue'].map((h) => (
                    <th key={h} style={cell}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {issues.map((issue, i) => (
                  <tr key={`${issue.check}-${i}`}>
                    <td style={cell}><Badge colors={RED}>{CHECK_LABELS[issue.check] || issue.check}</Badge></td>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                      {issue.course ? <strong>{issue.course.code}</strong> : '-'}
                    </td>
                    <td style={cell}>{issue.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

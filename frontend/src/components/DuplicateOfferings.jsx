import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';

const panel = { background: 'var(--card)', padding: 12, borderRadius: 6, maxWidth: 1240 };
const field = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14 };
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)' };

function termName(term) {
  return `${term.season} ${term.academicYear}`;
}

function termDate(term) {
  return new Date(term.termStart).getTime();
}

export default function DuplicateOfferings({ onDuplicated, onCancel }) {
  const [terms, setTerms] = useState([]);
  const [sourceTermId, setSourceTermId] = useState('');
  const [targetTermId, setTargetTermId] = useState('');
  const [loadingTerms, setLoadingTerms] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api.get('/terms')
      .then((data) => {
        if (cancelled) return;
        const ordered = [...data].sort((a, b) => termDate(a) - termDate(b));
        setTerms(ordered);
        if (ordered.length) {
          setSourceTermId(ordered[0]._id);
          const firstFuture = ordered.find((term) => termDate(term) > termDate(ordered[0]));
          setTargetTermId(firstFuture ? firstFuture._id : '');
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingTerms(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const sourceTerm = terms.find((term) => term._id === sourceTermId);
  const targetTerms = useMemo(
    () => sourceTerm ? terms.filter((term) => termDate(term) > termDate(sourceTerm)) : [],
    [sourceTerm, terms]
  );

  function changeSource(id) {
    const nextSource = terms.find((term) => term._id === id);
    setSourceTermId(id);
    setTargetTermId((current) => {
      const currentTarget = terms.find((term) => term._id === current);
      if (currentTarget && nextSource && termDate(currentTarget) > termDate(nextSource)) return current;
      const firstFuture = terms.find((term) => nextSource && termDate(term) > termDate(nextSource));
      return firstFuture ? firstFuture._id : '';
    });
    setResult(null);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const data = await api.post('/offerings/duplicate', { sourceTermId, targetTermId });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loadingTerms) return <p>Loading academic terms...</p>;

  return (
    <section>
      <h1>Duplicate course offerings</h1>
      <p>
        Copy offerings from an earlier term as drafts in a later term. Existing target offerings are skipped;
        slot assignment counts reset to zero, and no student schedules or history are copied.
      </p>

      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {terms.length < 2 && !error && (
        <p>At least two academic terms are needed to duplicate offerings.</p>
      )}

      <form onSubmit={submit} style={panel}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <label style={field}>
            <span>Copy from</span>
            <select value={sourceTermId} onChange={(event) => changeSource(event.target.value)} required>
              {terms.map((term) => <option key={term._id} value={term._id}>{termName(term)}</option>)}
            </select>
          </label>
          <label style={field}>
            <span>Copy to later term</span>
            <select value={targetTermId} onChange={(event) => { setTargetTermId(event.target.value); setResult(null); }} required>
              {targetTerms.map((term) => <option key={term._id} value={term._id}>{termName(term)}</option>)}
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="submit" disabled={busy || Boolean(result) || !sourceTermId || !targetTermId || targetTerms.length === 0}>
            {busy ? 'Copying offerings...' : result ? 'Copy completed' : 'Duplicate offerings'}
          </button>
          {result ? (
            <button
              type="button"
              onClick={() => (onDuplicated ? onDuplicated(result) : onCancel && onCancel())}
              disabled={busy}
            >
              Done
            </button>
          ) : (
            onCancel && <button type="button" onClick={onCancel} disabled={busy}>Cancel</button>
          )}
        </div>
      </form>

      {result && (
        <div style={{ ...panel, marginTop: 8 }}>
          <p role="status" style={{ color: '#067647' }}>
            Copied {result.copied.length} offering(s) from {termName(result.sourceTerm)} to {termName(result.targetTerm)}.
            {' '}{result.skipped.length} already existed and were skipped.
          </p>

          {result.skipped.length > 0 && (
            <>
              <h2>Skipped offerings</h2>
              <ul>
                {result.skipped.map((item, index) => <li key={`${item.courseCode}-${index}`}>{item.courseCode}: {item.reason}</li>)}
              </ul>
            </>
          )}

          {result.conflicts.length > 0 ? (
            <>
              <h2>Conflicts to review</h2>
              <ul>
                {result.conflicts.map((conflict, index) => (
                  <li key={`${conflict.type}-${conflict.courseCode}-${conflict.withCourseCode}-${index}`}>
                    {conflict.message} ({conflict.day}, {conflict.startTime}–{conflict.endTime})
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>No room or instructor overlaps found in the target term.</p>
          )}

          {result.copied.length > 0 && (
            <>
              <h2>Created as drafts</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      {['Course', 'Status', 'Slots'].map((heading) => <th key={heading} style={cell}>{heading}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {result.copied.map((item) => (
                      <tr key={item._id}>
                        <td style={cell}>{item.courseCode}</td>
                        <td style={cell}>{item.status}</td>
                        <td style={cell}>{item.slotCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

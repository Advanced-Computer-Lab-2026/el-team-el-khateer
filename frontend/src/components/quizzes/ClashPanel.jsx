import { useState } from 'react';
import { api } from '../../api/client';
import Modal from '../schedule/Modal';
import { formatQuizDay, RANGE_DASH } from './MonthCalendar';

// Owner: Reem | Sprint 3 feature: Quiz Clash Response (student side)
// Shown on the Quiz calendar when two of the student's quizzes overlap. The student reports it in one click;
// the coordinator answers once for everyone taking both courses, and the answer appears here.

const time = (q) => `${q.startTime}${RANGE_DASH}${q.endTime}`;
const name = (q) => `${q.course.code} ${q.title}`;

function ClashStatus({ clash }) {
  if (clash.status === 'resolved') {
    return clash.decision === 'makeup'
      ? <span className="pill pill-ok">Makeup scheduled</span>
      : <span className="pill pill-muted">Answered: no change</span>;
  }
  if (clash.reportedByMe) return <span className="pill" style={{ background: 'var(--sun-soft)', color: 'var(--ink)' }}>Reported, waiting for coordinator</span>;
  return <span className="pill pill-bad">Clash</span>;
}

function Answer({ clash }) {
  if (clash.status !== 'resolved') return null;
  if (clash.decision === 'makeup' && clash.makeup) {
    return (
      <div className="alert alert-ok" style={{ margin: '8px 0 0' }}>
        <strong>Coordinator's answer:</strong> take <strong>{name(clash.makeup.quiz)}</strong> as a makeup on{' '}
        <strong>{formatQuizDay(clash.makeup.date, { weekday: 'long', day: 'numeric', month: 'long' })}, {time(clash.makeup)}</strong> in{' '}
        <strong>{clash.makeup.room}</strong>. It is on your calendar.
        {clash.note && <div style={{ marginTop: 4 }}>{clash.note}</div>}
      </div>
    );
  }
  return (
    <div className="alert" style={{ margin: '8px 0 0', background: 'var(--surface-2)' }}>
      <strong>Coordinator's answer:</strong> no change. {clash.note}
    </div>
  );
}

export default function ClashPanel({ clashes, onReported }) {
  const [reporting, setReporting] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!clashes.length) return null;
  const waiting = clashes.filter((c) => c.status === 'not_reported').length;

  async function send() {
    setBusy(true);
    setError('');
    try {
      await api.post('/quiz-clashes', { quizIds: reporting.quizzes.map((q) => q._id), message });
      setNotice('Clash reported. The coordinator will answer it once for everyone affected, and you will get a notification.');
      setReporting(null);
      setMessage('');
      await onReported();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" style={{ marginBottom: 14, borderColor: waiting ? 'var(--coral)' : undefined }}>
      <h3>
        Quiz clashes
        <span className="count">{clashes.length}</span>
      </h3>
      {notice && <p role="status" className="alert alert-ok" style={{ margin: '8px 14px 0' }}>{notice}</p>}
      <div style={{ display: 'grid', gap: 10, padding: '10px 14px 12px' }}>
        {clashes.map((c) => {
          const [a, b] = c.quizzes;
          return (
            <div key={c.key} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', background: 'var(--card)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong>{formatQuizDay(a.date, { weekday: 'long', day: 'numeric', month: 'long' })}</strong>
                <ClashStatus clash={c} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 10, alignItems: 'center', marginTop: 8 }}>
                {[a, b].map((q, i) => (
                  <div key={q._id} style={{ gridColumn: i === 0 ? 1 : 3, padding: '6px 10px', borderRadius: 8, background: 'var(--sun-soft)' }}>
                    <div style={{ fontWeight: 600 }}>{name(q)}</div>
                    <div style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{time(q)} · {q.room}</div>
                  </div>
                ))}
                <span style={{ gridColumn: 2, gridRow: 1, fontWeight: 700, color: 'var(--coral)' }}>overlaps</span>
              </div>
              <Answer clash={c} />
              {c.status === 'open' && c.reportedByMe && (
                <p style={{ fontSize: 13, color: 'var(--muted)', margin: '8px 0 0' }}>
                  {c.reportCount === 1 ? 'You reported this clash.' : `You and ${c.reportCount - 1} other student${c.reportCount === 2 ? '' : 's'} reported this clash.`}
                </p>
              )}
              {c.status === 'not_reported' && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                  <button type="button" className="btn-primary" onClick={() => { setReporting(c); setError(''); setNotice(''); }}>
                    Report clash
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {reporting && (
        <Modal
          title="Report quiz clash"
          onClose={() => setReporting(null)}
          footer={
            <>
              <button type="button" onClick={() => setReporting(null)} disabled={busy}>Back</button>
              <button type="button" className="btn-primary" onClick={send} disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            <strong>{name(reporting.quizzes[0])}</strong> and <strong>{name(reporting.quizzes[1])}</strong> overlap on{' '}
            {formatQuizDay(reporting.quizzes[0].date)}. The coordinator answers once for every student taking both courses.
          </p>
          <div className="field">
            <label htmlFor="clash-msg">Message to the coordinator (optional)</label>
            <textarea id="clash-msg" rows={3} maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Both quizzes are in different buildings." />
          </div>
          {error && <p role="alert" className="alert alert-error" style={{ marginBottom: 0 }}>{error}</p>}
        </Modal>
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { formatQuizDay, RANGE_DASH } from '../components/quizzes/MonthCalendar';

// Owner: Reem | Sprint 3 feature: Quiz Clash Response (coordinator side)
// Students report two quizzes that overlap. All reports of the same two quizzes are ONE clash here, and the
// coordinator answers it ONCE (a makeup, or no change with a reason). The answer goes to every student who takes
// both courses, and the decision stays recorded.

const time = (q) => `${q.startTime}${RANGE_DASH}${q.endTime}`;
const name = (q) => `${q.course.code} ${q.title}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const longDay = (date) => formatQuizDay(date, { weekday: 'long', day: 'numeric', month: 'long' });
const muted = { color: 'var(--muted)', fontSize: 13 };
const EMPTY = { decision: 'makeup', makeupFor: '', date: '', startTime: '', endTime: '', room: '', note: '' };

function QuizBox({ quiz, highlight }) {
  return (
    <div style={{ padding: '8px 10px', borderRadius: 8, background: highlight ? 'var(--chip)' : 'var(--sun-soft)', minWidth: 0 }}>
      <div style={{ fontWeight: 600 }}>{name(quiz)}</div>
      <div style={{ fontSize: 13 }}>{quiz.course.name}</div>
      <div style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{time(quiz)} · {quiz.room}</div>
      {quiz.status === 'cancelled' && <span className="pill pill-bad" style={{ marginTop: 4 }}>Cancelled</span>}
    </div>
  );
}

function DecisionForm({ clash, today, onDone }) {
  const [form, setForm] = useState({ ...EMPTY, makeupFor: clash.quizzes[1]._id });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const isMakeup = form.decision === 'makeup';

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = isMakeup ? form : { decision: 'no_change', note: form.note };
      const res = await api.patch(`/quiz-clashes/${clash._id}/decision`, body);
      onDone(`Answer sent to ${plural(res.notified, 'student')}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 10, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <legend style={{ fontWeight: 600, marginBottom: 6 }}>Your answer (once, for everyone)</legend>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="radio" name={`d-${clash._id}`} value="makeup" checked={isMakeup} onChange={set('decision')} /> Schedule a makeup
        </label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="radio" name={`d-${clash._id}`} value="no_change" checked={!isMakeup} onChange={set('decision')} /> No change
        </label>
      </fieldset>

      {isMakeup && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'start' }}>
          <div className="field" style={{ minWidth: 220, flex: 1 }}>
            <label htmlFor={`mf-${clash._id}`}>Makeup for</label>
            <select id={`mf-${clash._id}`} value={form.makeupFor} onChange={set('makeupFor')} required>
              {clash.quizzes.map((q) => (
                <option key={q._id} value={q._id}>{name(q)}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`md-${clash._id}`}>Date</label>
            <input id={`md-${clash._id}`} type="date" min={today} value={form.date} onChange={set('date')} required />
            <small style={{ ...muted, minHeight: 16 }}>{form.date ? longDay(form.date) : ' '}</small>
          </div>
          <div className="field">
            <label htmlFor={`ms-${clash._id}`}>From</label>
            <input id={`ms-${clash._id}`} type="time" min="08:00" max="20:00" value={form.startTime} onChange={set('startTime')} required />
          </div>
          <div className="field">
            <label htmlFor={`me-${clash._id}`}>To</label>
            <input id={`me-${clash._id}`} type="time" min="08:00" max="20:00" value={form.endTime} onChange={set('endTime')} required />
          </div>
          <div className="field" style={{ minWidth: 160, flex: 1 }}>
            <label htmlFor={`mr-${clash._id}`}>Room</label>
            <input id={`mr-${clash._id}`} value={form.room} onChange={set('room')} maxLength={120} placeholder="e.g. C7.301" required />
          </div>
        </div>
      )}

      <div className="field">
        <label htmlFor={`mn-${clash._id}`}>{isMakeup ? 'Note for students (optional)' : 'Reason for students (required)'}</label>
        <textarea
          id={`mn-${clash._id}`}
          rows={2}
          maxLength={500}
          value={form.note}
          onChange={set('note')}
          required={!isMakeup}
          placeholder={isMakeup ? 'e.g. Same content as the original quiz.' : 'e.g. The quizzes are 30 minutes apart in practice; both proctors know.'}
        />
      </div>

      {error && <p role="alert" className="alert alert-error" style={{ margin: 0 }}>{error}</p>}
      <div>
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? 'Sending…' : `Send answer to ${plural(clash.affectedCount, 'student')}`}
        </button>
      </div>
    </form>
  );
}

function Decision({ clash }) {
  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)', display: 'grid', gap: 4 }}>
      {clash.decision === 'makeup' && clash.makeup ? (
        <div>
          <span className="pill pill-ok">Makeup</span>{' '}
          <strong>{name(clash.makeup.quiz)}</strong> on {longDay(clash.makeup.date)}, {time(clash.makeup)} in <strong>{clash.makeup.room}</strong>
        </div>
      ) : (
        <div><span className="pill pill-muted">No change</span></div>
      )}
      {clash.note && <div style={{ fontSize: 14 }}>{clash.note}</div>}
      <div style={muted}>
        Answered {clash.decidedAt ? new Date(clash.decidedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''} ·
        sent to {plural(clash.notifiedCount, 'student')}
      </div>
    </div>
  );
}

export default function QuizClashes() {
  const [status, setStatus] = useState('open');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load(s = status) {
    try {
      setData(await api.get(`/quiz-clashes?status=${s}`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    setData(null);
    load(status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function done(message) {
    setNotice(message);
    await load();
  }

  return (
    <div>
      <h2>Quiz clashes</h2>
      <p className="page-lead">
        Students report quizzes that overlap. Every report of the same two quizzes is collected into one clash, so you answer once
        and the answer reaches every student who takes both courses.
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }} role="tablist" aria-label="Which clashes to show">
        {[
          ['open', `Waiting for an answer${data && data.openCount ? ` (${data.openCount})` : ''}`],
          ['resolved', 'Answered'],
        ].map(([value, text]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={status === value}
            className={status === value ? 'btn-primary' : ''}
            onClick={() => { setStatus(value); setNotice(''); }}
          >
            {text}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="alert alert-error">{error}</p>}
      {notice && <p role="status" className="alert alert-ok">{notice}</p>}
      {!data && !error && <p className="empty-note">Loading...</p>}
      {data && data.clashes.length === 0 && (
        <p className="empty-note">{status === 'open' ? 'No clashes are waiting for an answer.' : 'No clashes have been answered yet.'}</p>
      )}

      <div style={{ display: 'grid', gap: 14 }}>
        {data &&
          data.clashes.map((c) => {
            const [a, b] = c.quizzes;
            return (
              <section key={c._id} className="panel">
                <h3 style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                  <span>{longDay(a.date)}</span>
                  <span style={{ fontWeight: 500, fontSize: 13 }}>
                    {plural(c.affectedCount, 'student')} take both courses · {plural(c.reportCount, 'report')}
                  </span>
                </h3>
                <div style={{ padding: '10px 14px 12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 10, alignItems: 'center' }}>
                    <QuizBox quiz={a} highlight={c.makeup && String(c.makeup.quiz._id) === String(a._id)} />
                    <span style={{ fontWeight: 700, color: 'var(--coral)' }}>overlaps</span>
                    <QuizBox quiz={b} highlight={c.makeup && String(c.makeup.quiz._id) === String(b._id)} />
                  </div>
                  {c.status === 'open' && !c.stillClashing && (
                    <p className="alert" style={{ margin: '10px 0 0', background: 'var(--surface-2)' }}>
                      These quizzes no longer overlap (one was moved or cancelled). You can answer "No change" and explain.
                    </p>
                  )}

                  <details style={{ marginTop: 10 }} open={c.status === 'open'}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Student reports ({c.reports.length})</summary>
                    <ul style={{ margin: '6px 0 0', paddingLeft: 18, display: 'grid', gap: 4 }}>
                      {c.reports.map((r, i) => (
                        <li key={i}>
                          <strong>{r.student ? r.student.fullName : 'Deleted student'}</strong>
                          {r.student && r.student.studentId ? ` (${r.student.studentId})` : ''}
                          <span style={muted}> · {new Date(r.reportedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                          {r.message && <div style={{ fontSize: 14 }}>"{r.message}"</div>}
                        </li>
                      ))}
                    </ul>
                  </details>

                  {c.status === 'open' ? (
                    <DecisionForm clash={c} today={data.today} onDone={done} />
                  ) : (
                    <Decision clash={c} />
                  )}
                </div>
              </section>
            );
          })}
      </div>
    </div>
  );
}

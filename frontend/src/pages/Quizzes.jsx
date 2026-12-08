import { useEffect, useState } from 'react';
import { api } from '../api/client';
import Modal from '../components/schedule/Modal';
import MonthCalendar, { QuizStatus, formatQuizDay, RANGE_DASH } from '../components/quizzes/MonthCalendar';

// Owner: Reem | Sprint 3 feature: Quiz Calendar (coordinator side)
// The coordinator enters a quiz once. It appears on the quiz calendar of every student taking the course
// that term, and each of them gets a notification. Changing or cancelling it notifies them again.

const EMPTY_FORM = { course: '', title: '', date: '', startTime: '', endTime: '', room: '', notes: '' };
const muted = { color: 'var(--muted)', fontSize: 13 };

function toForm(q) {
  return { course: q.course._id, title: q.title, date: q.date, startTime: q.startTime, endTime: q.endTime, room: q.room, notes: q.notes || '' };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function Quizzes() {
  const [terms, setTerms] = useState([]);
  const [termId, setTermId] = useState('');
  const [info, setInfo] = useState(null); // { term, courses }
  const [list, setList] = useState(null); // { today, quizzes }
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editing, setEditing] = useState(null); // null = new quiz, otherwise the quiz being changed
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState(null); // quiz opened from the calendar
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');

  // Terms list + the current term as the default
  useEffect(() => {
    Promise.all([api.get('/terms'), api.get('/terms/current').catch(() => null)])
      .then(([all, current]) => {
        const sorted = [...all].sort((a, b) => new Date(b.termStart) - new Date(a.termStart));
        setTerms(sorted);
        setTermId((current && current._id) || (sorted[0] && sorted[0]._id) || '');
      })
      .catch((err) => setError(err.message));
  }, []);

  async function load(id = termId) {
    if (!id) return;
    try {
      const [c, q] = await Promise.all([api.get(`/quizzes/courses?term=${id}`), api.get(`/quizzes?term=${id}`)]);
      setInfo(c);
      setList(q);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    setInfo(null);
    setList(null);
    resetForm();
    load(termId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termId]);

  function resetForm() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
  }

  function startEdit(q) {
    setSelected(null);
    setEditing(q);
    setForm(toForm(q));
    setFormError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      if (editing) {
        const { course, ...changes } = form; // the course of a quiz cannot change
        const res = await api.put(`/quizzes/${editing._id}`, changes);
        setNotice(
          res.changes.length
            ? `${res.quiz.course.code} ${res.quiz.title} updated. ${plural(res.notified, 'student')} notified about the new ${res.changes.join(', ')}.`
            : `${res.quiz.course.code} ${res.quiz.title} updated.`
        );
      } else {
        const res = await api.post('/quizzes', { ...form, term: termId });
        setNotice(
          `${res.quiz.course.code} ${res.quiz.title} added. It is now on ${plural(res.notified, 'student')}' calendars and they were notified.`
        );
      }
      resetForm();
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmCancel() {
    setSaving(true);
    try {
      const res = await api.patch(`/quizzes/${cancelling._id}/cancel`, { reason });
      setNotice(`${res.quiz.course.code} ${res.quiz.title} cancelled.${res.notified ? ` ${plural(res.notified, 'student')} notified.` : ''}`);
      setCancelling(null);
      setReason('');
      if (editing && editing._id === cancelling._id) resetForm();
      await load();
    } catch (err) {
      setError(err.message);
      setCancelling(null);
    } finally {
      setSaving(false);
    }
  }

  const chosenCourse = info && info.courses.find((c) => String(c._id) === String(form.course));
  const today = list ? list.today : '';
  const quizzes = list ? list.quizzes : [];
  const upcoming = quizzes.filter((q) => q.date >= today);

  return (
    <div>
      <h2>Quizzes</h2>
      <p className="page-lead">
        Enter a quiz once. It appears on the quiz calendar of every student taking the course, with the time and room, and they are
        notified. Changes and cancellations reach them the same way.
      </p>

      <div className="toolbar" style={{ display: 'flex', alignItems: 'end', gap: 12, marginBottom: 14 }}>
        <div className="field">
          <label htmlFor="qz-term">Term</label>
          <select id="qz-term" value={termId} onChange={(e) => setTermId(e.target.value)}>
            {terms.map((t) => (
              <option key={t._id} value={t._id}>{t.season} {t.academicYear}</option>
            ))}
          </select>
        </div>
        {info && <small style={muted}>Teaching period: {formatQuizDay(info.term.teachingStart)} to {formatQuizDay(info.term.teachingEnd)}</small>}
      </div>

      {error && <p role="alert" className="alert alert-error">{error}</p>}
      {notice && <p role="status" className="alert alert-ok">{notice}</p>}

      {/* ---- Form ---- */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <h3>{editing ? `Change ${editing.course.code} ${editing.title}` : 'Add a quiz'}</h3>
        <form onSubmit={submit} style={{ padding: '10px 14px', display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'start' }}>
            <div className="field" style={{ minWidth: 260, flex: 2 }}>
              <label htmlFor="qz-course">Course</label>
              <select id="qz-course" value={form.course} onChange={set('course')} required disabled={Boolean(editing) || !info}>
                <option value="">{info ? 'Choose a course' : 'Loading courses...'}</option>
                {info &&
                  info.courses.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.code} {c.name} ({plural(c.studentCount, 'student')})
                    </option>
                  ))}
              </select>
              <small style={{ ...muted, minHeight: 16 }}>
                {chosenCourse ? `Will appear on ${plural(chosenCourse.studentCount, 'student')}' calendars` : editing ? 'The course of a quiz cannot change' : ' '}
              </small>
            </div>
            <div className="field" style={{ flex: 1, minWidth: 140 }}>
              <label htmlFor="qz-title">Title</label>
              <input id="qz-title" value={form.title} onChange={set('title')} placeholder="e.g. Quiz 2" maxLength={80} required />
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'start' }}>
            <div className="field">
              <label htmlFor="qz-date">Date</label>
              <input
                id="qz-date"
                type="date"
                value={form.date}
                onChange={set('date')}
                min={info ? (today > info.term.teachingStart ? today : info.term.teachingStart) : undefined}
                max={info ? info.term.teachingEnd : undefined}
                required
              />
              <small style={{ ...muted, minHeight: 16 }}>
                {form.date ? formatQuizDay(form.date, { weekday: 'long', day: 'numeric', month: 'long' }) : ' '}
              </small>
            </div>
            <div className="field">
              <label htmlFor="qz-start">From</label>
              <input id="qz-start" type="time" value={form.startTime} onChange={set('startTime')} min="08:00" max="20:00" required />
            </div>
            <div className="field">
              <label htmlFor="qz-end">To</label>
              <input id="qz-end" type="time" value={form.endTime} onChange={set('endTime')} min="08:00" max="20:00" required />
            </div>
            <div className="field" style={{ flex: 1, minWidth: 200 }}>
              <label htmlFor="qz-room">Room</label>
              <input id="qz-room" value={form.room} onChange={set('room')} placeholder="e.g. C7.201, C7.203" maxLength={120} required />
            </div>
          </div>
          <div className="field">
            <label htmlFor="qz-notes">Notes for students (optional)</label>
            <textarea id="qz-notes" rows={2} value={form.notes} onChange={set('notes')} maxLength={500} placeholder="e.g. Covers lectures 1-4. Bring your ID." />
          </div>
          {formError && <p role="alert" className="alert alert-error" style={{ margin: 0 }}>{formError}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn-primary" disabled={saving || !termId}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Add quiz'}
            </button>
            {editing && (
              <button type="button" onClick={resetForm} disabled={saving}>Stop editing</button>
            )}
          </div>
        </form>
      </section>

      {/* ---- Calendar ---- */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <h3>Calendar</h3>
        {list ? (
          <MonthCalendar key={termId} quizzes={quizzes} today={today} onSelect={setSelected} showCourseName />
        ) : (
          <p className="empty-note">Loading...</p>
        )}
      </section>

      {/* ---- List ---- */}
      <section className="panel">
        <h3>
          Upcoming quizzes
          {upcoming.length > 0 && <span className="count">{upcoming.length}</span>}
        </h3>
        {list && upcoming.length === 0 && <p className="empty-note">No upcoming quizzes in this term.</p>}
        {upcoming.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Course</th>
                <th>Quiz</th>
                <th>Room</th>
                <th>Students</th>
                <th>Status</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {upcoming.map((q) => (
                <tr key={q._id} style={{ opacity: q.status === 'cancelled' ? 0.65 : 1 }}>
                  <td>{formatQuizDay(q.date)}</td>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{q.startTime}{RANGE_DASH}{q.endTime}</td>
                  <td>{q.course.code}</td>
                  <td>{q.title}</td>
                  <td>{q.room}</td>
                  <td>{q.studentCount}</td>
                  <td><QuizStatus quiz={q} today={today} /></td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {q.status !== 'cancelled' && (
                      <>
                        <button type="button" className="btn-sm" onClick={() => startEdit(q)}>Change</button>{' '}
                        <button type="button" className="btn-sm btn-danger" onClick={() => { setCancelling(q); setReason(''); }}>Cancel</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ---- Quiz opened from the calendar ---- */}
      {selected && (
        <Modal
          title={`${selected.course.code} ${selected.title}`}
          onClose={() => setSelected(null)}
          footer={
            selected.status !== 'cancelled' && selected.date >= today ? (
              <>
                <button type="button" className="btn-danger" onClick={() => { setCancelling(selected); setReason(''); setSelected(null); }}>Cancel quiz</button>
                <button type="button" className="btn-primary" onClick={() => startEdit(selected)}>Change</button>
              </>
            ) : null
          }
        >
          <p style={{ margin: '0 0 6px' }}>{selected.course.name}</p>
          <p style={{ margin: '0 0 6px' }}>
            {formatQuizDay(selected.date, { weekday: 'long', day: 'numeric', month: 'long' })}, {selected.startTime}{RANGE_DASH}{selected.endTime}
          </p>
          <p style={{ margin: '0 0 6px' }}>Room: {selected.room}</p>
          <p style={{ margin: '0 0 6px' }}>On {plural(selected.studentCount, 'student')}' calendars</p>
          <QuizStatus quiz={selected} today={today} />
          {selected.notes && <p style={{ ...muted, whiteSpace: 'pre-wrap' }}>{selected.notes}</p>}
          {selected.cancelReason && <p style={muted}>Reason: {selected.cancelReason}</p>}
        </Modal>
      )}

      {/* ---- Cancel confirmation ---- */}
      {cancelling && (
        <Modal
          title={`Cancel ${cancelling.course.code} ${cancelling.title}?`}
          onClose={() => setCancelling(null)}
          footer={
            <>
              <button type="button" onClick={() => setCancelling(null)} disabled={saving}>Keep quiz</button>
              <button type="button" className="btn-danger" onClick={confirmCancel} disabled={saving}>
                {saving ? 'Cancelling…' : 'Cancel quiz'}
              </button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            It will show as cancelled on {plural(cancelling.studentCount, 'student')}' calendars and they will be notified.
          </p>
          <div className="field">
            <label htmlFor="qz-reason">Reason (optional, students see it)</label>
            <textarea id="qz-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </Modal>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import Modal from '../components/schedule/Modal';
import MonthCalendar, { QuizStatus, formatQuizDay, RANGE_DASH } from '../components/quizzes/MonthCalendar';
import ClashPanel from '../components/quizzes/ClashPanel';

// Owner: Reem | Sprint 3 feature: Quiz Calendar (student side, both student types)
// Every quiz the coordinator entered for a course in my processed schedule, in one official place.

function QuizDetails({ quiz, today, onClose }) {
  return (
    <Modal title={`${quiz.course.code} ${quiz.title}`} onClose={onClose} width={440}>
      <dl className="dl" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 14px', margin: 0 }}>
        <dt>Course</dt>
        <dd style={{ margin: 0 }}>{quiz.course.code} {quiz.course.name}</dd>
        <dt>Date</dt>
        <dd style={{ margin: 0 }}>{formatQuizDay(quiz.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</dd>
        <dt>Time</dt>
        <dd style={{ margin: 0, fontVariantNumeric: 'tabular-nums' }}>{quiz.startTime}{RANGE_DASH}{quiz.endTime}</dd>
        <dt>Room</dt>
        <dd style={{ margin: 0 }}>{quiz.room}</dd>
        <dt>Status</dt>
        <dd style={{ margin: 0 }}>
          {quiz.takenAsMakeup ? <span className="pill pill-muted">You take the makeup instead</span> : <QuizStatus quiz={quiz} today={today} />}
          {quiz.makeup && <span className="pill pill-ok" style={{ marginLeft: 6 }}>Makeup for a quiz clash</span>}
        </dd>
        {quiz.notes && (
          <>
            <dt>Notes</dt>
            <dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{quiz.notes}</dd>
          </>
        )}
        {quiz.status === 'cancelled' && quiz.cancelReason && (
          <>
            <dt>Reason</dt>
            <dd style={{ margin: 0 }}>{quiz.cancelReason}</dd>
          </>
        )}
      </dl>
    </Modal>
  );
}

export default function QuizCalendar() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [clashData, setClashData] = useState({ clashes: [], makeups: [] });

  // Quiz clashes (Sprint 3, Quiz Clash Response) load next to the quizzes; a failure there never hides the calendar.
  const loadClashes = () =>
    api
      .get('/quiz-clashes/me')
      .then(setClashData)
      .catch(() => setClashData({ clashes: [], makeups: [] }));

  useEffect(() => {
    api
      .get('/quizzes/me')
      .then(setData)
      .catch((err) => setError(err.message));
    loadClashes();
  }, []);

  if (error) return <p role="alert" className="alert alert-error">{error}</p>;
  if (!data) return <p className="empty-note">Loading your quizzes...</p>;

  if (!data.scheduleProcessed) {
    return (
      <div>
        <h2>Quiz calendar</h2>
        <p className="empty-note">
          Your quizzes appear here once your schedule is processed. <Link to="/schedule">Go to My schedule</Link>
        </p>
      </div>
    );
  }

  const today = data.today;
  // A quiz moved to a makeup for me stays visible (marked), and the makeup is added as its own entry.
  const replaced = new Set(clashData.makeups.map((m) => m.replaces));
  const items = [
    ...data.quizzes.map((q) => (replaced.has(String(q._id)) ? { ...q, takenAsMakeup: true } : q)),
    ...clashData.makeups,
  ].sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  const counts = (q) => q.status !== 'cancelled' && !q.takenAsMakeup;
  const upcoming = items.filter((q) => q.date >= today);
  const nextQuiz = upcoming.find(counts);
  const past = items.filter((q) => q.date < today && counts(q)).reverse();

  return (
    <div>
      <h2>Quiz calendar</h2>
      <p className="page-lead">
        Every quiz for the courses in your schedule, entered by the coordinator. This is the official list: if a quiz moves or is
        cancelled, it changes here and you get a notification.
      </p>

      {nextQuiz && (
        <div className="stat-row" style={{ marginBottom: 14 }}>
          <div className="stat">
            <span className="stat-label">Next quiz</span>
            <span className="stat-value" style={{ fontSize: 18 }}>{nextQuiz.course.code} {nextQuiz.title}</span>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              {formatQuizDay(nextQuiz.date)}, {nextQuiz.startTime}{RANGE_DASH}{nextQuiz.endTime} · {nextQuiz.room}
            </span>
          </div>
          <div className="stat">
            <span className="stat-label">Upcoming</span>
            <span className="stat-value">{upcoming.filter(counts).length}</span>
          </div>
        </div>
      )}

      <ClashPanel clashes={clashData.clashes} onReported={loadClashes} />

      <section className="panel" style={{ marginBottom: 14 }}>
        <h3>Calendar</h3>
        <MonthCalendar quizzes={items} today={today} onSelect={setSelected} />
      </section>

      <section className="panel">
        <h3>
          Upcoming quizzes
          {upcoming.length > 0 && <span className="count">{upcoming.length}</span>}
        </h3>
        {upcoming.length === 0 ? (
          <p className="empty-note">No upcoming quizzes.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Course</th>
                <th>Quiz</th>
                <th>Room</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {upcoming.map((q) => (
                <tr key={q._id} onClick={() => setSelected(q)} style={{ cursor: 'pointer', opacity: counts(q) ? 1 : 0.65 }}>
                  <td>{formatQuizDay(q.date)}</td>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{q.startTime}{RANGE_DASH}{q.endTime}</td>
                  <td>{q.course.code}</td>
                  <td>{q.title}</td>
                  <td>{q.room}</td>
                  <td>
                    {q.takenAsMakeup ? <span className="pill pill-muted">Makeup instead</span> : <QuizStatus quiz={q} today={today} />}
                    {q.makeup && <span className="pill pill-ok" style={{ marginLeft: 6 }}>Makeup</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {past.length > 0 && (
          <p style={{ fontSize: 13, color: 'var(--muted)' }}>
            {past.length} past quiz{past.length === 1 ? '' : 'zes'} this term (see the calendar).
          </p>
        )}
      </section>

      {selected && <QuizDetails quiz={selected} today={today} onClose={() => setSelected(null)} />}
    </div>
  );
}

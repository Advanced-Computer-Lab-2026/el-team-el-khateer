import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import Modal from '../components/schedule/Modal';
import MonthCalendar, { QuizStatus, formatQuizDay, RANGE_DASH } from '../components/quizzes/MonthCalendar';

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
        <dd style={{ margin: 0 }}><QuizStatus quiz={quiz} today={today} /></dd>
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

  useEffect(() => {
    api
      .get('/quizzes/me')
      .then(setData)
      .catch((err) => setError(err.message));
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
  const upcoming = data.quizzes.filter((q) => q.date >= today);
  const nextQuiz = upcoming.find((q) => q.status !== 'cancelled');
  const past = data.quizzes.filter((q) => q.date < today && q.status !== 'cancelled').reverse();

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
            <span className="stat-value">{upcoming.filter((q) => q.status !== 'cancelled').length}</span>
          </div>
        </div>
      )}

      <section className="panel" style={{ marginBottom: 14 }}>
        <h3>Calendar</h3>
        <MonthCalendar quizzes={data.quizzes} today={today} onSelect={setSelected} />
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
                <tr key={q._id} onClick={() => setSelected(q)} style={{ cursor: 'pointer', opacity: q.status === 'cancelled' ? 0.65 : 1 }}>
                  <td>{formatQuizDay(q.date)}</td>
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{q.startTime}{RANGE_DASH}{q.endTime}</td>
                  <td>{q.course.code}</td>
                  <td>{q.title}</td>
                  <td>{q.room}</td>
                  <td><QuizStatus quiz={q} today={today} /></td>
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

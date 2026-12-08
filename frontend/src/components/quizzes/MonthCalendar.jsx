import { useMemo, useState } from 'react';

// Owner: Reem | Sprint 3 feature: Quiz Calendar
// A month grid of quizzes, used by the student's Quiz calendar and the coordinator's Quizzes page.
// Weeks start on Saturday (the university week); Friday is shown greyed out.
// Quiz dates are plain 'YYYY-MM-DD' strings in the university's timezone, so no Date/timezone maths on them.

const WEEKDAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

export const RANGE_DASH = ' – ';

// "Sun 20 Dec" from '2026-12-20'
export function formatQuizDay(date, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
}

export function QuizStatus({ quiz, today }) {
  if (quiz.status === 'cancelled') return <span className="pill pill-bad">Cancelled</span>;
  if (quiz.date < today) return <span className="pill pill-muted">Done</span>;
  if (quiz.date === today) return <span className="pill pill-ok">Today</span>;
  return <span className="pill" style={{ background: 'var(--sun-soft)', color: 'var(--ink)' }}>Upcoming</span>;
}

// The month to open on: the next upcoming quiz's month, else this month.
function startMonth(quizzes, today) {
  const next = quizzes.find((q) => q.status !== 'cancelled' && q.date >= today);
  const [y, m] = (next ? next.date : today).split('-').map(Number);
  return { y, m: m - 1 };
}

export default function MonthCalendar({ quizzes, today, onSelect, showCourseName = false }) {
  const [view, setView] = useState(() => startMonth(quizzes, today));

  const byDate = useMemo(() => {
    const map = new Map();
    quizzes.forEach((q) => {
      if (!map.has(q.date)) map.set(q.date, []);
      map.get(q.date).push(q);
    });
    map.forEach((list) => list.sort((a, b) => a.startTime.localeCompare(b.startTime)));
    return map;
  }, [quizzes]);

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const lead = (first.getDay() + 1) % 7; // Saturday = column 0
    const days = new Date(view.y, view.m + 1, 0).getDate();
    const list = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= days; d += 1) list.push(d);
    while (list.length % 7) list.push(null);
    return list;
  }, [view]);

  const move = (step) =>
    setView(({ y, m }) => {
      const d = new Date(y, m + step, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  const monthName = new Date(view.y, view.m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const inMonth = quizzes.filter((q) => q.date.startsWith(`${view.y}-${pad(view.m + 1)}`) && q.status !== 'cancelled').length;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 14px' }}>
        <button type="button" className="btn-sm" onClick={() => move(-1)} aria-label="Previous month">‹ Prev</button>
        <div style={{ textAlign: 'center' }}>
          <strong aria-live="polite">{monthName}</strong>
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            {inMonth === 0 ? 'No quizzes this month' : `${inMonth} quiz${inMonth === 1 ? '' : 'zes'} this month`}
          </div>
        </div>
        <button type="button" className="btn-sm" onClick={() => move(1)} aria-label="Next month">Next ›</button>
      </div>

      <div role="grid" aria-label={`Quizzes in ${monthName}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', borderTop: '1px solid var(--border)' }}>
        {WEEKDAYS.map((w) => (
          <div key={w} role="columnheader" style={{ padding: '6px 8px', fontSize: 12, fontWeight: 600, color: 'var(--muted)', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
            {w}
          </div>
        ))}
        {cells.map((d, i) => {
          const date = d ? ymd(view.y, view.m, d) : null;
          const items = (date && byDate.get(date)) || [];
          const friday = i % 7 === 6;
          const isToday = date === today;
          return (
            <div
              key={i}
              role="gridcell"
              aria-label={date ? `${formatQuizDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}${items.length ? `, ${items.length} quiz${items.length === 1 ? '' : 'zes'}` : ''}` : undefined}
              style={{
                minHeight: 88,
                padding: 5,
                borderRight: i % 7 === 6 ? 0 : '1px solid var(--border)',
                borderBottom: '1px solid var(--border)',
                background: !d ? 'transparent' : friday ? 'var(--surface-2)' : 'var(--card)',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
                minWidth: 0,
              }}
            >
              {d && (
                <span
                  style={{
                    alignSelf: 'flex-start',
                    fontSize: 12,
                    fontWeight: isToday ? 700 : 500,
                    padding: '0 6px',
                    borderRadius: 999,
                    background: isToday ? 'var(--accent)' : 'transparent',
                    color: isToday ? 'var(--on-accent)' : friday ? 'var(--muted)' : 'var(--ink-2)',
                  }}
                >
                  {d}
                </span>
              )}
              {items.map((q) => {
                const cancelled = q.status === 'cancelled';
                const muted = cancelled || q.takenAsMakeup; // Quiz Clash Response: replaced by a makeup for this student
                return (
                  <button
                    key={q._id}
                    type="button"
                    onClick={() => onSelect && onSelect(q)}
                    title={`${q.course.code} ${q.title}, ${q.startTime}-${q.endTime}, ${q.room}${cancelled ? ' (cancelled)' : ''}`}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      minHeight: 0,
                      padding: '3px 6px',
                      fontSize: 11.5,
                      lineHeight: 1.3,
                      borderRadius: 6,
                      border: `1px solid ${muted ? 'var(--border)' : '#7fa322'}`,
                      background: muted ? 'var(--chip)' : 'var(--sun-soft)',
                      color: muted ? 'var(--muted)' : 'var(--ink)',
                      textDecoration: cancelled ? 'line-through' : 'none',
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                      textOverflow: 'ellipsis',
                      cursor: 'pointer',
                    }}
                  >
                    <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{q.startTime}</strong> {q.course.code}
                    {showCourseName ? ` ${q.title}` : ''}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

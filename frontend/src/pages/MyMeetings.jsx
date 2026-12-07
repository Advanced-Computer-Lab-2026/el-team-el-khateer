import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/schedule/Modal';
import {
  TOPIC_LABELS,
  StatusPill,
  formatDay,
  formatRange,
  formatTime,
  isToday,
  groupByDay,
  Place,
  Message,
  Segmented,
  muted,
} from '../components/officeHours/shared';

// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// An advising student books a meeting with their own advisor, sees their next meeting,
// cancels it (at least 12 hours before), and reads the summary the advisor shared afterwards.

const CANCEL_NOTICE_HOURS = 12; // same rule as the server
const NOTE_MAX = 500;
const REASON_MAX = 300;

const hoursUntil = (date) => (new Date(date) - Date.now()) / 3600000;

export default function MyMeetings() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdvising = user && user.studentType === 'advising';

  const [booking, setBooking] = useState(null); // { advisor, reason, myUpcoming, slots } (null = loading)
  const [range, setRange] = useState('upcoming');
  const [meetings, setMeetings] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState('');

  const [toBook, setToBook] = useState(null); // slot chosen in the booking pop-up
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');
  const [toCancel, setToCancel] = useState(null); // meeting chosen in the cancel pop-up
  const [cancelReason, setCancelReason] = useState('');

  async function loadBooking() {
    try {
      setBooking(await api.get('/advisors/office-hours/available'));
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }

  async function loadMeetings(which = range) {
    try {
      const data = await api.get(`/advisors/office-hours/my-meetings?range=${which}`);
      setMeetings(data.meetings);
    } catch (err) {
      setLoadError(err.message);
    }
  }

  useEffect(() => {
    if (isAdvising) loadBooking();
  }, [isAdvising]);

  useEffect(() => {
    if (!isAdvising) return;
    setMeetings(null);
    loadMeetings(range);
  }, [isAdvising, range]); // eslint-disable-line react-hooks/exhaustive-deps

  // Runs one request, shows the server's message and reloads both sections
  async function run(request, what) {
    setMessage({ type: '', text: '' });
    setBusy(what);
    try {
      const data = await request();
      setMessage({ type: 'success', text: data.message });
      await Promise.all([loadBooking(), loadMeetings()]);
      return true;
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
      await loadBooking(); // e.g. someone else took the slot: show the fresh list
      return false;
    } finally {
      setBusy('');
    }
  }

  // ---- S1: book ----
  function openBooking(slot) {
    setTopic('');
    setNote('');
    setToBook(slot);
  }

  async function confirmBooking(e) {
    e.preventDefault();
    const ok = await run(
      () => api.post(`/advisors/office-hours/slots/${toBook._id}/book`, { topic, note }),
      'book'
    );
    setToBook(null); // close either way; on error the message explains and the list is fresh
    if (ok) window.scrollTo({ top: 0, behavior: 'smooth' }); // show "Your next meeting"
  }

  // ---- S2: cancel ----
  function openCancel(meeting) {
    setCancelReason('');
    setToCancel(meeting);
  }

  async function confirmCancel(e) {
    e.preventDefault();
    const ok = await run(
      () => api.patch(`/advisors/office-hours/slots/${toCancel._id}/cancel-booking`, { reason: cancelReason }),
      'cancel'
    );
    if (ok) setToCancel(null);
  }

  const back = (
    <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/profile'))} style={{ marginBottom: 8 }}>
      ← Back
    </button>
  );

  if (!isAdvising) {
    return (
      <div className="page-narrow">
        {back}
        <h2>My meetings</h2>
        <p className="empty-note">Meetings with an advisor are for advising students only.</p>
      </div>
    );
  }

  const advisor = booking && booking.advisor;
  const next = booking && booking.myUpcoming;
  const advisorFirstName = advisor ? advisor.fullName.split(' ')[0] : 'your advisor';

  return (
    <div style={{ maxWidth: 980 }}>
      {back}
      <h2>My meetings</h2>
      <p className="page-lead">Book a meeting with your advisor, and find the summary of every meeting you had.</p>

      <Message message={message} />
      {loadError && <p role="alert" className="alert alert-error">{loadError}</p>}
      {!loadError && booking === null && <p>Loading...</p>}

      {booking && (
        <div className="stack">
          {/* ---- Your next meeting ---- */}
          {next && (
            <section className="panel" aria-labelledby="next-title" style={{ borderColor: 'var(--guc-gold)' }}>
              <h3 id="next-title">Your next meeting</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, padding: '14px', alignItems: 'center' }}>
                <div style={{ textAlign: 'center', minWidth: 86, padding: '8px 10px', borderRadius: 'var(--radius)', background: 'var(--gold-soft)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--gold-ink)' }}>
                    {isToday(next.startsAt) ? 'Today' : formatDay(next.startsAt).split(' ')[0]}
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{formatTime(next.startsAt)}</div>
                  <div style={{ fontSize: 12, ...muted }}>{formatDay(next.startsAt).split(' ').slice(1).join(' ')}</div>
                </div>
                <div style={{ flex: 1, minWidth: 220, display: 'grid', gap: 3 }}>
                  <strong>{formatRange(next)} with {next.advisor.fullName}</strong>
                  <span><Place slot={next} /></span>
                  <span style={muted}>
                    {TOPIC_LABELS[next.topic]}
                    {next.studentNote && ` · “${next.studentNote}”`}
                  </span>
                </div>
                <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                  {hoursUntil(next.startsAt) >= CANCEL_NOTICE_HOURS ? (
                    <button type="button" disabled={Boolean(busy)} onClick={() => openCancel(next)}>
                      Cancel meeting
                    </button>
                  ) : (
                    <>
                      <small style={{ ...muted, maxWidth: 230, textAlign: 'right' }}>
                        Less than {CANCEL_NOTICE_HOURS} hours left, so it can no longer be cancelled here.
                      </small>
                      <a className="btn" href={`mailto:${next.advisor.email}`}>Email {next.advisor.fullName.split(' ')[0]}</a>
                    </>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* ---- Book a meeting ---- */}
          <section className="panel" aria-labelledby="book-title">
            <h3 id="book-title">{advisor ? `Book a meeting with ${advisor.fullName}` : 'Book a meeting'}</h3>

            {booking.reason && <p className="empty-note">{booking.reason}</p>}

            {!booking.reason && next && (
              <p className="empty-note">
                You already have a meeting booked. To pick a different time, cancel it first (at least {CANCEL_NOTICE_HOURS} hours before).
              </p>
            )}

            {!booking.reason && !next && booking.slots.length === 0 && (
              <>
                <p className="empty-note">{advisorFirstName} hasn&apos;t published any free office hours yet. Check again later, or email them.</p>
                <div className="panel-actions">
                  <a className="btn" href={`mailto:${advisor.email}`}>Email {advisorFirstName}</a>
                </div>
              </>
            )}

            {!booking.reason && !next && booking.slots.length > 0 && (
              <div style={{ padding: '10px 14px', display: 'grid', gap: 12 }}>
                <small style={muted}>Choose a time. You can have one upcoming meeting at a time.</small>
                {groupByDay(booking.slots).map((day) => (
                  <div key={day.day} style={{ display: 'grid', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>
                      {formatDay(day.date)}
                      {isToday(day.date) && <span className="pill pill-ok" style={{ marginLeft: 8 }}>Today</span>}
                      <span style={{ ...muted, fontWeight: 400, marginLeft: 8 }}>
                        <Place slot={day.items[0]} />
                      </span>
                    </strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {day.items.map((slot) => (
                        <button
                          key={slot._id}
                          type="button"
                          onClick={() => openBooking(slot)}
                          disabled={Boolean(busy)}
                          aria-label={`Book ${formatRange(slot)}`}
                          style={{ minWidth: 76, fontVariantNumeric: 'tabular-nums' }}
                        >
                          {formatTime(slot.startsAt)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ---- History ---- */}
          <section className="panel" aria-labelledby="history-title">
            <h3 id="history-title" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>My meetings</span>
              <Segmented
                label="Which meetings to show"
                value={range}
                onChange={setRange}
                options={[
                  { value: 'upcoming', label: 'Upcoming' },
                  { value: 'past', label: 'Past' },
                ]}
              />
            </h3>

            {meetings === null && <p className="empty-note">Loading your meetings...</p>}
            {meetings && meetings.length === 0 && (
              <p className="empty-note">{range === 'upcoming' ? 'No upcoming meetings.' : 'No past meetings yet.'}</p>
            )}
            {meetings && meetings.length > 0 && (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {meetings.map((m) => (
                  <li key={m._id} style={{ padding: '10px 14px', borderTop: '1px solid var(--border)', display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                      <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatRange(m)}</strong>
                      <StatusPill status={m.status} />
                      <span style={muted}>
                        with {m.advisor.fullName} · <Place slot={m} /> · {TOPIC_LABELS[m.topic] || 'Meeting'}
                      </span>
                    </div>
                    {m.status === 'cancelled' && m.cancelReason && (
                      <small style={muted}>Cancelled by your advisor: {m.cancelReason}</small>
                    )}
                    {m.status === 'no_show' && <small style={muted}>You were marked as not attending this meeting.</small>}
                    {m.status === 'attended' && (
                      m.studentSummary ? (
                        <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderLeft: '4px solid var(--guc-gold)', borderRadius: 'var(--radius-sm)', padding: '8px 12px' }}>
                          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--gold-ink)' }}>
                            Summary from {m.advisor.fullName}
                          </div>
                          <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{m.studentSummary}</p>
                        </div>
                      ) : (
                        <small style={muted}>Your advisor has not shared a summary for this meeting.</small>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* ---- Booking pop-up ---- */}
      {toBook && (
        <Modal title="Book this meeting" onClose={() => setToBook(null)} width={480}>
          <form onSubmit={confirmBooking} style={{ display: 'grid', gap: 12 }}>
            <div style={{ background: 'var(--gold-soft)', borderRadius: 'var(--radius-sm)', padding: '8px 12px' }}>
              <strong>{formatRange(toBook)}</strong>
              <div style={muted}>
                with {advisor.fullName} · <Place slot={toBook} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="mm-topic">What is it about?</label>
              <select id="mm-topic" value={topic} onChange={(e) => setTopic(e.target.value)} required>
                <option value="" disabled>Choose a topic</option>
                {Object.entries(TOPIC_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="mm-note">Note for your advisor (optional)</label>
              <textarea
                id="mm-note"
                rows={3}
                maxLength={NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. I want to take extra hours next semester"
                aria-describedby="mm-note-count"
              />
              <small id="mm-note-count" style={{ ...muted, textAlign: 'right' }}>{note.length}/{NOTE_MAX}</small>
            </div>
            <small style={muted}>You can cancel up to {CANCEL_NOTICE_HOURS} hours before the meeting.</small>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setToBook(null)}>Back</button>
              <button type="submit" disabled={Boolean(busy) || !topic}>{busy === 'book' ? 'Booking…' : 'Book meeting'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* ---- Cancel pop-up ---- */}
      {toCancel && (
        <Modal title="Cancel this meeting" onClose={() => setToCancel(null)} width={460}>
          <form onSubmit={confirmCancel} style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0 }}>
              Cancel your meeting on {formatRange(toCancel)} with {toCancel.advisor.fullName}? The time becomes free for other students, and your advisor is notified.
            </p>
            <div className="field">
              <label htmlFor="mm-cancel-reason">Reason (optional)</label>
              <textarea id="mm-cancel-reason" rows={2} maxLength={REASON_MAX} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setToCancel(null)}>Keep meeting</button>
              <button type="submit" disabled={Boolean(busy)}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel meeting'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

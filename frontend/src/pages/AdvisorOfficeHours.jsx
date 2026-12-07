import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { confirmDialog } from '../components/confirmDialog';
import Modal from '../components/schedule/Modal';
import TimeCombo, { typedTime } from '../components/officeHours/TimeCombo';
import {
  TOPIC_LABELS,
  StatusPill,
  formatDay,
  formatRange,
  formatTimes,
  isToday,
  groupByDay,
  Place,
  Message,
  Segmented,
  muted,
  srOnly,
} from '../components/officeHours/shared';

// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// The advisor publishes office-hour slots, sees who booked them, cancels a slot,
// and after a meeting records Attended / No-show with private notes and a summary for the student.

const SLOT_LENGTHS = [10, 15, 20, 30, 45, 60];
const cell = { padding: '7px 10px' };

// Today's date as YYYY-MM-DD in local time (the minimum for the date picker)
function todayInput() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

// How many slots the form would create (shown live under the form)
function countSlots(form) {
  const from = parseTime(form.from);
  const to = parseTime(form.to);
  if (!form.date || !from || !to) return 0;
  const minutes = toMinutes(to) - toMinutes(from);
  return minutes > 0 ? Math.floor(minutes / Number(form.slotMinutes)) * Number(form.repeatWeeks) : 0;
}

// The exact slots that will be created, grouped by week, for the preview under the form
function previewSlots(form) {
  const from = parseTime(form.from);
  const to = parseTime(form.to);
  if (!form.date || !from || !to) return [];
  const length = Number(form.slotMinutes);
  const weeks = [];
  for (let w = 0; w < Number(form.repeatWeeks); w += 1) {
    const day = new Date(`${form.date}T12:00`);
    day.setDate(day.getDate() + 7 * w);
    const times = [];
    for (let m = toMinutes(from); m + length <= toMinutes(to); m += length) times.push(toHhmm(m));
    if (times.length > 0) weeks.push({ day: day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), times });
  }
  return weeks;
}

const EMPTY_FORM = { date: '', from: '10:00', to: '11:00', slotMinutes: 20, repeatWeeks: 1, mode: 'in_person', location: '' };

// Office hours run between 08:00 and 20:00, picked in 15-minute steps (easier than typing a time)
const DAY_START = 8 * 60;
const DAY_END = 20 * 60;
const STEP = 15;
const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const timesBetween = (from, to) => {
  const list = [];
  for (let m = from; m <= to; m += STEP) list.push(toHhmm(m));
  return list;
};

// The first start time that is still in the future when the chosen date is today
function earliestStart(date) {
  if (!date || date !== todayInput()) return DAY_START;
  const now = new Date();
  const next = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / STEP) * STEP;
  return Math.max(DAY_START, next);
}

// "Thursday 10 December" under the date picker
const longDay = (date) =>
  date ? new Date(`${date}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : '';

// Understands what people type: "9" -> 09:00, "930" -> 09:30, "9.30" -> 09:30, "9:30 pm" -> 21:30.
// Returns "HH:MM", or null when it is not a time. (Same rules as the time box itself.)
const parseTime = typedTime;

// The message shown under From / To, or '' when the value is fine
function timeErrors(form) {
  const from = parseTime(form.from);
  const to = parseTime(form.to);
  const errors = { from: '', to: '' };
  if (!from) errors.from = 'Type a time like 09:30';
  else if (toMinutes(from) < DAY_START || toMinutes(from) >= DAY_END) errors.from = 'Office hours run between 08:00 and 20:00';
  else if (form.date === todayInput() && toMinutes(from) <= new Date().getHours() * 60 + new Date().getMinutes()) {
    errors.from = 'This time has already passed today';
  }
  if (!to) errors.to = 'Type a time like 10:30';
  else if (toMinutes(to) > DAY_END) errors.to = 'Office hours end by 20:00';
  else if (from && toMinutes(to) <= toMinutes(from)) errors.to = 'Must be after the start time';
  return errors;
}

export default function AdvisorOfficeHours() {
  const navigate = useNavigate();
  const [range, setRange] = useState('upcoming'); // 'upcoming' | 'past'
  const [slots, setSlots] = useState(null); // null = loading
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState(''); // '' = idle, otherwise what is being saved ('publish', 'cancel', 'outcome')
  const [form, setForm] = useState(EMPTY_FORM);
  const [toCancel, setToCancel] = useState(null); // booked slot waiting for a cancel reason
  const [cancelReason, setCancelReason] = useState('');
  const [outcomeFor, setOutcomeFor] = useState(null); // meeting whose outcome is being recorded
  const [outcome, setOutcome] = useState({ outcome: 'attended', privateNotes: '', studentSummary: '' });

  async function loadSlots(which = range) {
    try {
      const data = await api.get(`/advisors/office-hours/slots/mine?range=${which}`);
      setSlots(data.slots);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }

  useEffect(() => {
    setSlots(null);
    loadSlots(range);
  }, [range]); // eslint-disable-line react-hooks/exhaustive-deps

  // Runs one request, shows its message and reloads the list
  async function run(request, what = 'action') {
    setMessage({ type: '', text: '' });
    setBusy(what);
    try {
      const data = await request();
      setMessage({ type: 'success', text: data.message });
      await loadSlots();
      return true;
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
      return false;
    } finally {
      setBusy('');
    }
  }

  // ---- A1: publish ----
  // Editing the form again hides the result of the previous action, so old messages never confuse
  const edit = (change) => {
    if (message.text) setMessage({ type: '', text: '' });
    setForm(change);
  };
  const setField = (field) => (e) => {
    const value = e.target.value;
    edit((f) => ({ ...f, [field]: value }));
  };

  const fromOptions = timesBetween(earliestStart(form.date), DAY_END - STEP);
  const toOptions = timesBetween((parseTime(form.from) ? toMinutes(parseTime(form.from)) : DAY_START) + STEP, DAY_END);

  // Changing the date or the start keeps the range valid: From moves to the first free time today,
  // and To moves to one hour after From when it no longer fits.
  function fixRange(next, moveToFirstFreeTime = false) {
    const parsedFrom = parseTime(next.from);
    const parsedTo = parseTime(next.to);
    if (!parsedFrom) return next; // leave unreadable text alone; the message under the box explains it
    let from = toMinutes(parsedFrom);
    if (moveToFirstFreeTime && from < earliestStart(next.date)) from = earliestStart(next.date);
    if (from > DAY_END - STEP) from = DAY_END - STEP;
    let to = parsedTo ? toMinutes(parsedTo) : from + 60;
    if (to <= from) to = Math.min(from + 60, DAY_END);
    return { ...next, from: toHhmm(from), to: toHhmm(to) };
  }
  // A new date moves From to the first time still free today (e.g. it is 17:05 -> 17:15)
  const setDate = (e) => {
    const value = e.target.value;
    edit((f) => fixRange({ ...f, date: value }, true));
  };
  // Typing keeps exactly what was typed; picking a time from the list (or leaving the box) tidies it up
  const typeTime = (field) => (text) => edit((f) => ({ ...f, [field]: text }));
  const pickTime = (field) => (time) => edit((f) => (field === 'from' ? fixRange({ ...f, from: time }) : { ...f, to: time }));
  const tidyTime = (field) => () =>
    setForm((f) => {
      const parsed = parseTime(f[field]);
      if (!parsed) return f;
      const next = { ...f, [field]: parsed };
      return field === 'from' ? fixRange(next) : next;
    });
  const errors = timeErrors(form);
  const timesOk = !errors.from && !errors.to;
  const willCreate = countSlots(form);
  const preview = timesOk ? previewSlots(form) : [];
  const hasPlace = form.location.trim().length > 0;
  // What the advisor still has to do, in the order of the form
  const nextStep = !form.date
    ? 'Choose a date.'
    : !timesOk
      ? 'Fix the time above to continue.'
      : willCreate === 0
        ? `The time range is shorter than one ${form.slotMinutes}-minute meeting.`
        : !hasPlace
          ? `Add ${form.mode === 'online' ? 'a meeting link' : 'a room'} to publish.`
          : `Students will be able to book ${willCreate} slot${willCreate === 1 ? '' : 's'} of ${form.slotMinutes} minutes:`;

  async function handlePublish(e) {
    e.preventDefault();
    const ok = await run(() =>
      api.post('/advisors/office-hours/slots', {
        // The browser turns the local date + time into an exact moment (UTC) for the server
        startsAt: new Date(`${form.date}T${parseTime(form.from)}`).toISOString(),
        endsAt: new Date(`${form.date}T${parseTime(form.to)}`).toISOString(),
        slotMinutes: Number(form.slotMinutes),
        repeatWeeks: Number(form.repeatWeeks),
        mode: form.mode,
        location: form.location,
      }),
      'publish'
    );
    if (ok) {
      setForm((f) => ({ ...EMPTY_FORM, mode: f.mode, location: f.location })); // keep the room for the next block
      if (range !== 'upcoming') setRange('upcoming');
    }
  }

  // ---- A2: cancel ----
  async function handleCancel(slot) {
    if (slot.status === 'booked') {
      setCancelReason('');
      setToCancel(slot); // a booked meeting needs a reason, the student will read it
      return;
    }
    const sure = await confirmDialog(`Cancel the open slot on ${formatRange(slot)}?`, {
      title: 'Cancel slot',
      confirmLabel: 'Cancel slot',
      cancelLabel: 'Keep it',
    });
    if (sure) run(() => api.patch(`/advisors/office-hours/slots/${slot._id}/cancel`, {}), 'cancel');
  }

  async function confirmCancelBooked(e) {
    e.preventDefault();
    const slot = toCancel;
    const ok = await run(() => api.patch(`/advisors/office-hours/slots/${slot._id}/cancel`, { reason: cancelReason }), 'cancel');
    if (ok) setToCancel(null);
  }

  // ---- A3: outcome ----
  function openOutcome(slot) {
    setOutcome({
      outcome: slot.status === 'no_show' ? 'no_show' : 'attended',
      privateNotes: slot.privateNotes || '',
      studentSummary: slot.studentSummary || '',
    });
    setOutcomeFor(slot);
  }

  async function saveOutcome(e) {
    e.preventDefault();
    const body = { ...outcome, studentSummary: outcome.outcome === 'no_show' ? '' : outcome.studentSummary };
    const ok = await run(() => api.patch(`/advisors/office-hours/slots/${outcomeFor._id}/outcome`, body), 'outcome');
    if (ok) setOutcomeFor(null);
  }

  const now = new Date();
  const canCancel = (s) => ['open', 'booked'].includes(s.status) && new Date(s.startsAt) > now;
  const canRecord = (s) => ['booked', 'attended', 'no_show'].includes(s.status) && new Date(s.startsAt) <= now;
  const needsOutcome = (s) => s.status === 'booked' && new Date(s.startsAt) <= now;

  // A one-line count in the list header, e.g. "2 booked · 6 open"
  const count = (test) => (slots || []).filter(test).length;
  const summaryText =
    range === 'upcoming'
      ? `${count((s) => s.status === 'booked')} booked · ${count((s) => s.status === 'open')} open`
      : `${count(needsOutcome)} need an outcome · ${count((s) => s.status === 'attended')} attended`;

  return (
    <div>
      <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/profile'))} style={{ marginBottom: 8 }}>
        ← Back
      </button>
      <h2>Office hours</h2>
      <p className="page-lead">Publish times when your advising students can book a meeting with you, and keep a record of each meeting.</p>

      <Message message={message} />

      {/* ---- Publish form ---- */}
      <section className="panel" style={{ marginBottom: 14 }}>
        <h3>Publish office hours</h3>
        <form onSubmit={handlePublish} style={{ padding: '10px 14px', display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'start' }}>
            <div className="field">
              <label htmlFor="oh-date">Date</label>
              <input id="oh-date" type="date" min={todayInput()} value={form.date} onChange={setDate} required aria-describedby="oh-day" />
              <small id="oh-day" style={{ ...muted, minHeight: 16 }}>{longDay(form.date)}</small>
            </div>
            <div className="field">
              <label htmlFor="oh-from">From</label>
              <TimeCombo
                id="oh-from"
                value={form.from}
                options={fromOptions}
                placeholder="09:00"
                onType={typeTime('from')}
                onPick={pickTime('from')}
                onCommit={tidyTime('from')}
                invalid={Boolean(errors.from)}
                describedBy="oh-from-hint"
              />
              <small id="oh-from-hint" style={{ minHeight: 16, color: errors.from ? 'var(--red-dark)' : 'var(--muted)' }}>
                {errors.from || 'Type or pick'}
              </small>
            </div>
            <div className="field">
              <label htmlFor="oh-to">To</label>
              <TimeCombo
                id="oh-to"
                value={form.to}
                options={toOptions}
                placeholder="10:00"
                onType={typeTime('to')}
                onPick={pickTime('to')}
                onCommit={tidyTime('to')}
                invalid={Boolean(errors.to)}
                describedBy="oh-to-hint"
              />
              <small id="oh-to-hint" style={{ minHeight: 16, color: errors.to ? 'var(--red-dark)' : 'var(--muted)' }}>
                {errors.to || 'Type or pick'}
              </small>
            </div>
            <div className="field">
              <label htmlFor="oh-length">Each meeting</label>
              <select id="oh-length" value={form.slotMinutes} onChange={setField('slotMinutes')}>
                {SLOT_LENGTHS.map((m) => (
                  <option key={m} value={m}>{m} minutes</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="oh-repeat">Repeat</label>
              <select id="oh-repeat" value={form.repeatWeeks} onChange={setField('repeatWeeks')}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((w) => (
                  <option key={w} value={w}>{w === 1 ? 'Only this week' : `Weekly for ${w} weeks`}</option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
            <div className="field">
              <label htmlFor="oh-mode">Where</label>
              <select id="oh-mode" value={form.mode} onChange={setField('mode')}>
                <option value="in_person">In person</option>
                <option value="online">Online</option>
              </select>
            </div>
            <div className="field" style={{ flex: 1, minWidth: 240 }}>
              <label htmlFor="oh-location">{form.mode === 'online' ? 'Meeting link' : 'Room'}</label>
              <input
                id="oh-location"
                value={form.location}
                onChange={setField('location')}
                placeholder={form.mode === 'online' ? 'e.g. https://meet.google.com/...' : 'e.g. C7.201'}
                maxLength={200}
                required
              />
            </div>
            <button type="submit" disabled={Boolean(busy) || !timesOk || willCreate === 0 || !hasPlace}>
              {busy === 'publish' ? 'Publishing…' : `Publish ${willCreate > 0 ? `${willCreate} slot${willCreate === 1 ? '' : 's'}` : ''}`}
            </button>
          </div>
          <div aria-live="polite" style={{ display: 'grid', gap: 6 }}>
            <small style={muted}>{nextStep}</small>
            {hasPlace && preview.length > 0 && (
              <div style={{ display: 'grid', gap: 4 }}>
                {preview.map((week) => (
                  <div key={week.day} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                    <strong style={{ minWidth: 96, fontSize: 13 }}>{week.day}</strong>
                    {week.times.map((t) => (
                      <span key={t} className="chip-stat" style={{ padding: '1px 8px', fontVariantNumeric: 'tabular-nums' }}>{t}</span>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </section>

      {/* ---- My slots ---- */}
      <section className="panel">
        <h3 style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span>
            My slots
            {slots && slots.length > 0 && <span className="count">{summaryText}</span>}
          </span>
          <Segmented
            label="Which slots to show"
            value={range}
            onChange={setRange}
            options={[
              { value: 'upcoming', label: 'Upcoming' },
              { value: 'past', label: 'Past meetings' },
            ]}
          />
        </h3>

        {loadError && <p role="alert" className="alert alert-error" style={{ margin: 10 }}>{loadError}</p>}
        {!loadError && slots === null && <p className="empty-note">Loading your slots...</p>}
        {!loadError && slots && slots.length === 0 && (
          <p className="empty-note">
            {range === 'upcoming' ? 'You have no upcoming office hours. Publish some above.' : 'No past office hours yet.'}
          </p>
        )}

        {!loadError && slots && slots.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', border: 0, borderRadius: 0 }}>
              <thead>
                <tr>
                  <th style={cell}>Time</th>
                  <th style={cell}>Where</th>
                  <th style={cell}>Status</th>
                  <th style={cell}>Student</th>
                  <th style={cell}>Topic and note</th>
                  <th style={cell}><span style={srOnly}>Actions</span></th>
                </tr>
              </thead>
              {groupByDay(slots).map((group) => (
                <tbody key={group.day}>
                  <tr>
                    <th colSpan={6} scope="colgroup" style={{ ...cell, textTransform: 'none', letterSpacing: 0, fontSize: 13, borderBottom: '1px solid var(--border)' }}>
                      {formatDay(group.date)}
                      {isToday(group.date) && <span className="pill pill-ok" style={{ marginLeft: 8 }}>Today</span>}
                    </th>
                  </tr>
                  {group.items.map((s) => {
                    const dim = s.status === 'cancelled';
                    return (
                      <tr key={s._id} style={dim ? { color: 'var(--muted)' } : undefined}>
                        <td style={{ ...cell, whiteSpace: 'nowrap', fontWeight: 600 }}>{formatTimes(s)}</td>
                        <td style={cell}><Place slot={s} /></td>
                        <td style={cell}>
                          <StatusPill status={needsOutcome(s) ? 'needs_outcome' : s.status} />
                          {s.status === 'cancelled' && s.cancelReason && (
                            <div><small>{s.cancelReason}</small></div>
                          )}
                        </td>
                        <td style={cell}>
                          {s.student ? (
                            <>
                              <Link to={`/students/${encodeURIComponent(s.student.studentId)}`} title="Open student details">
                                {s.student.fullName}
                              </Link>
                              <div><small style={muted}>{s.student.studentId}</small></div>
                            </>
                          ) : (
                            <span style={muted}>—</span>
                          )}
                        </td>
                        <td style={cell}>
                          {s.topic ? TOPIC_LABELS[s.topic] : <span style={muted}>—</span>}
                          {s.studentNote && <div><small style={muted}>“{s.studentNote}”</small></div>}
                          {s.studentSummary && <div><small style={{ color: '#067647' }}>Summary shared with the student</small></div>}
                        </td>
                        <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {canCancel(s) && (
                            <button
                              type="button"
                              className="btn-sm"
                              disabled={Boolean(busy)}
                              onClick={() => handleCancel(s)}
                              aria-label={`${s.status === 'booked' ? 'Cancel meeting' : 'Cancel slot'} on ${formatRange(s)}`}
                            >
                              {s.status === 'booked' ? 'Cancel meeting' : 'Cancel slot'}
                            </button>
                          )}
                          {canRecord(s) && (
                            <button
                              type="button"
                              className="btn-sm"
                              disabled={Boolean(busy)}
                              onClick={() => openOutcome(s)}
                              style={s.status === 'booked' ? { background: 'var(--ink)', borderColor: 'var(--ink)', color: '#fff' } : undefined}
                            >
                              {s.status === 'booked' ? 'Record outcome' : 'Edit record'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </section>

      {/* ---- Cancel a booked meeting: the student reads the reason ---- */}
      {toCancel && (
        <Modal title="Cancel this meeting" onClose={() => setToCancel(null)} width={460}>
          <form onSubmit={confirmCancelBooked} style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0 }}>
              {toCancel.student.fullName} booked {formatRange(toCancel)}. They will be notified and will see your reason.
            </p>
            <div className="field">
              <label htmlFor="oh-cancel-reason">Reason</label>
              <textarea id="oh-cancel-reason" rows={3} maxLength={300} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} required />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setToCancel(null)}>Keep meeting</button>
              <button type="submit" disabled={Boolean(busy) || !cancelReason.trim()}>{busy === 'cancel' ? 'Cancelling…' : 'Cancel meeting'}</button>
            </div>
          </form>
        </Modal>
      )}

      {/* ---- Record the outcome of a meeting ---- */}
      {outcomeFor && (
        <Modal title={`Meeting with ${outcomeFor.student.fullName}`} onClose={() => setOutcomeFor(null)} width={560}>
          <form onSubmit={saveOutcome} style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0, color: 'var(--muted)' }}>
              {formatRange(outcomeFor)} · {outcomeFor.topic ? TOPIC_LABELS[outcomeFor.topic] : 'No topic'}
            </p>
            <fieldset style={{ display: 'flex', gap: 16, padding: '6px 10px' }}>
              <legend>Did the student come?</legend>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" name="outcome" checked={outcome.outcome === 'attended'} onChange={() => setOutcome((o) => ({ ...o, outcome: 'attended' }))} />
                Attended
              </label>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" name="outcome" checked={outcome.outcome === 'no_show'} onChange={() => setOutcome((o) => ({ ...o, outcome: 'no_show' }))} />
                No-show
              </label>
            </fieldset>
            <div className="field">
              <label htmlFor="oh-notes">Private notes (only you and the coordinator see these)</label>
              <textarea id="oh-notes" rows={3} maxLength={2000} value={outcome.privateNotes} onChange={(e) => setOutcome((o) => ({ ...o, privateNotes: e.target.value }))} />
            </div>
            {outcome.outcome === 'attended' && (
              <div className="field">
                <label htmlFor="oh-summary">Summary for the student (they are notified and can read it)</label>
                <textarea id="oh-summary" rows={4} maxLength={2000} value={outcome.studentSummary} onChange={(e) => setOutcome((o) => ({ ...o, studentSummary: e.target.value }))} />
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setOutcomeFor(null)}>Close</button>
              <button type="submit" disabled={Boolean(busy)}>{busy === 'outcome' ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

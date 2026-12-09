import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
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
  RANGE_DASH,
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
    for (let m = toMinutes(from); m + length <= toMinutes(to); m += length) times.push(`${toHhmm(m)}${RANGE_DASH}${toHhmm(m + length)}`);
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

// Same limits as the server (officeHours.controller.js)
const MAX_BLOCK = 8 * 60; // one sitting is at most 8 hours
const MAX_SLOTS = 60; // slots created by one Publish

const meetingsText = (n) => `${n} meeting${n === 1 ? '' : 's'}`;
const durationText = (minutes) =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;

// THE RULE OF THE FORM: "To" is always the end of the last meeting, so the range is always whole meetings.
// fitRange(start, wanted, length) -> the closest valid range that starts at `start` and holds `wanted`
// meetings, shortened only when the day (20:00) or the 8-hour limit does not allow that many.
function fitRange(start, wanted, length) {
  const from = Math.min(start, DAY_END - length); // the first meeting must end by 20:00
  const most = Math.floor((Math.min(DAY_END, from + MAX_BLOCK) - from) / length);
  const meetings = Math.max(1, Math.min(wanted, most));
  return { from, to: from + meetings * length, meetings };
}

// How many whole meetings the form holds now (at least 1, so a too-short range becomes one meeting)
function meetingsNow(form) {
  const from = parseTime(form.from);
  const to = parseTime(form.to);
  if (!from || !to) return 1;
  return Math.max(1, Math.floor((toMinutes(to) - toMinutes(from)) / Number(form.slotMinutes)));
}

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
  const [toCancelOpen, setToCancelOpen] = useState(null); // open slot waiting for "Are you sure?"
  const [note, setNote] = useState('');
  // The last From that was confirmed (picked / Enter / left the box). Typing changes form.from letter by letter,
  // so the size of the range is measured from here, not from the half-typed text.
  const confirmedFrom = useRef(EMPTY_FORM.from); // explains a time the form changed by itself (e.g. To moved to 14:30)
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
    setNote('');
    setForm(change);
  };
  const setField = (field) => (e) => {
    const value = e.target.value;
    edit((f) => ({ ...f, [field]: value }));
  };

  const length = Number(form.slotMinutes);
  const fromParsed = parseTime(form.from);
  // From: every 15 minutes, as long as one meeting still ends by 20:00
  const fromOptions = timesBetween(earliestStart(form.date), DAY_END - length);
  // To: ONLY times where whole meetings end (From + 1, 2, 3... meetings), each with how many meetings it gives
  const toOptions = [];
  if (fromParsed) {
    const start = toMinutes(fromParsed);
    for (let end = start + length; end <= Math.min(DAY_END, start + MAX_BLOCK); end += length) toOptions.push(toHhmm(end));
  }
  const describeTo = (option) => {
    const minutes = toMinutes(option) - toMinutes(fromParsed);
    return `${meetingsText(minutes / length)} · ${durationText(minutes)}`;
  };

  // Puts a fitted range into the form and explains any change the advisor did not ask for
  function applyRange(base, start, wanted, explain) {
    const r = fitRange(start, wanted, Number(base.slotMinutes));
    confirmedFrom.current = toHhmm(r.from);
    edit({ ...base, from: toHhmm(r.from), to: toHhmm(r.to) });
    setNote(explain ? explain(r) : '');
  }
  const limitNote = (r, wanted) =>
    r.meetings < wanted
      ? `Shortened to ${meetingsText(r.meetings)} (until ${toHhmm(r.to)}): ${r.to === DAY_END ? 'office hours end by 20:00' : 'one sitting is at most 8 hours'}.`
      : '';

  // Meeting length changed: keep From, keep as many whole meetings as fit in the old range (at least one).
  // e.g. 14:00 - 14:20 then "30 minutes" -> 14:00 - 14:30 (1 meeting), 10:00 - 11:00 then "45" -> 10:00 - 10:45
  function changeLength(e) {
    const newLength = Number(e.target.value);
    const next = { ...form, slotMinutes: newLength };
    if (!fromParsed) return edit(next);
    const wanted = meetingsNow(next);
    applyRange(next, toMinutes(fromParsed), wanted, (r) =>
      r.from !== toMinutes(fromParsed)
        ? `From moved to ${toHhmm(r.from)} so a ${newLength}-minute meeting still ends by 20:00.`
        : r.to !== toMinutes(parseTime(form.to) || '00:00')
        ? `To moved to ${toHhmm(r.to)} so the time holds ${r.meetings === 1 ? 'one' : r.meetings} whole ${newLength}-minute meeting${r.meetings === 1 ? '' : 's'}.`
        : ''
    );
  }

  // New start: the whole range moves with it and keeps its meetings, like moving an event in a calendar
  function chooseFrom(text) {
    const t = parseTime(text);
    if (!t) return; // unreadable text stays; the message under the box explains it
    const wanted = meetingsNow({ ...form, from: confirmedFrom.current });
    if (t === confirmedFrom.current && form.from === t) return; // nothing changed
    applyRange(form, toMinutes(t), wanted, (r) =>
      r.from !== toMinutes(t) ? `From moved to ${toHhmm(r.from)} so a ${length}-minute meeting still ends by 20:00.` : limitNote(r, wanted)
    );
  }

  // New end: snapped DOWN to the end of the last whole meeting (the advisor is free until then, not after)
  function chooseTo(text) {
    const t = parseTime(text);
    if (!t || !fromParsed) return;
    const start = toMinutes(fromParsed);
    const asked = toMinutes(t);
    const whole = Math.floor((asked - start) / length);
    if (whole >= 1 && (asked - start) % length === 0 && asked <= Math.min(DAY_END, start + MAX_BLOCK)) {
      if (t !== form.to) edit({ ...form, to: t });
      setNote('');
      return;
    }
    applyRange(form, start, Math.max(1, whole), (r) => {
      if (whole < 1) return `To moved to ${toHhmm(r.to)}: one ${length}-minute meeting needs until then.`;
      if (r.meetings < whole) return limitNote(r, whole);
      return `To moved to ${toHhmm(r.to)}: ${t} would leave ${asked - r.to} minutes, not enough for another ${length}-minute meeting.`;
    });
  }

  // New date: if it is today, From moves to the first time still free (e.g. it is 17:05 -> 17:15)
  function setDate(e) {
    const next = { ...form, date: e.target.value };
    if (!fromParsed) return edit(next);
    const start = Math.max(toMinutes(fromParsed), earliestStart(next.date));
    const wanted = meetingsNow(form);
    applyRange(next, start, wanted, (r) =>
      r.from !== toMinutes(fromParsed) ? `From moved to ${toHhmm(r.from)}, the first time still free today.` : limitNote(r, wanted)
    );
  }

  // Typing keeps exactly what was typed; picking from the list, Enter, or leaving the box applies the rules
  const typeTime = (field) => (text) => edit({ ...form, [field]: text });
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
        : willCreate > MAX_SLOTS
          ? `That is ${willCreate} slots. You can publish up to ${MAX_SLOTS} at once: repeat for fewer weeks or choose a shorter time.`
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
    setToCancelOpen(slot); // nobody booked it, but cancelling cannot be undone, so ask first
  }

  async function confirmCancelOpen() {
    const ok = await run(() => api.patch(`/advisors/office-hours/slots/${toCancelOpen._id}/cancel`, {}), 'cancel');
    if (ok) setToCancelOpen(null);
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
              <label htmlFor="oh-length">Each meeting</label>
              <select id="oh-length" value={form.slotMinutes} onChange={changeLength}>
                {SLOT_LENGTHS.map((m) => (
                  <option key={m} value={m}>{m} minutes</option>
                ))}
              </select>
              <small style={{ ...muted, minHeight: 16 }}>Choose this first</small>
            </div>
            <div className="field">
              <label htmlFor="oh-from">From</label>
              <TimeCombo
                id="oh-from"
                value={form.from}
                options={fromOptions}
                placeholder="09:00"
                onType={typeTime('from')}
                onPick={chooseFrom}
                onCommit={() => chooseFrom(form.from)}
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
                onPick={chooseTo}
                onCommit={() => chooseTo(form.to)}
                describe={fromParsed ? describeTo : undefined}
                invalid={Boolean(errors.to)}
                describedBy="oh-to-hint"
              />
              <small id="oh-to-hint" style={{ minHeight: 16, color: errors.to ? 'var(--red-dark)' : 'var(--muted)' }}>
                {errors.to || 'End of the last meeting'}
              </small>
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
            <button type="submit" disabled={Boolean(busy) || !timesOk || willCreate === 0 || willCreate > MAX_SLOTS || !hasPlace}>
              {busy === 'publish' ? 'Publishing…' : `Publish ${willCreate > 0 ? `${willCreate} slot${willCreate === 1 ? '' : 's'}` : ''}`}
            </button>
          </div>
          <div aria-live="polite" style={{ display: 'grid', gap: 6 }}>
            {note && (
              <small role="status" style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--ink)' }}>
                <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
                  <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M8 7.2v3.6M8 5.2v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                {note}
              </small>
            )}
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

      {/* ---- Cancel an open slot: nobody booked it, but it cannot be undone ---- */}
      {toCancelOpen && (
        <Modal title="Cancel this slot?" onClose={() => setToCancelOpen(null)} width={440}>
          <div style={{ display: 'grid', gap: 12 }}>
            <p style={{ margin: 0 }}>
              <strong>{formatRange(toCancelOpen)}</strong>
              <br />
              Nobody has booked it yet. Students will no longer be able to book this time, and this cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setToCancelOpen(null)} autoFocus>Keep slot</button>
              <button type="button" className="btn-danger" onClick={confirmCancelOpen} disabled={Boolean(busy)}>
                {busy === 'cancel' ? 'Cancelling…' : 'Cancel slot'}
              </button>
            </div>
          </div>
        </Modal>
      )}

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

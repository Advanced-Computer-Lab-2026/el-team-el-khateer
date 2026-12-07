// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// Small pieces shared by the three office-hours pages (advisor, student, coordinator).

export const TOPIC_LABELS = {
  schedule_review: 'Schedule review',
  extra_hours: 'Extra hours',
  graduation_plan: 'Graduation plan',
  probation: 'Probation',
  other: 'Other',
};

const GOLD = { background: 'var(--gold-soft)', color: 'var(--gold-ink)' };

// Label + pill colour for every slot status (pill classes come from index.css).
// 'needs_outcome' is not stored: it is a booked meeting that already started.
const STATUS = {
  open: { label: 'Open', className: 'pill pill-muted' },
  booked: { label: 'Booked', className: 'pill', style: GOLD },
  needs_outcome: { label: 'Needs outcome', className: 'pill', style: GOLD },
  cancelled: { label: 'Cancelled', className: 'pill pill-bad' },
  attended: { label: 'Attended', className: 'pill pill-ok' },
  no_show: { label: 'No-show', className: 'pill pill-bad' },
};

export function StatusPill({ status }) {
  const s = STATUS[status] || { label: status, className: 'pill pill-muted' };
  return (
    <span className={s.className} style={s.style}>
      {s.label}
    </span>
  );
}

// "Tue 8 Dec" and "10:20" in the browser's time zone (Cairo on the university's laptops)
export const formatDay = (date) =>
  new Date(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
export const formatTime = (date) =>
  new Date(date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
// A time range the way calendars print it: an en dash with thin spaces ("10:00 – 10:20")
export const RANGE_DASH = '\u2009\u2013\u2009';
export const formatTimes = (slot) => `${formatTime(slot.startsAt)}${RANGE_DASH}${formatTime(slot.endsAt)}`;
export const formatRange = (slot) => `${formatDay(slot.startsAt)}, ${formatTimes(slot)}`;

export const isToday = (date) => new Date(date).toDateString() === new Date().toDateString();

// Splits a time-ordered list into [{ day, items }] so pages can show one heading per day
export function groupByDay(items, dateOf = (x) => x.startsAt) {
  const groups = [];
  items.forEach((item) => {
    const day = new Date(dateOf(item)).toDateString();
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, date: dateOf(item), items: [item] });
  });
  return groups;
}

// Where the meeting happens: the room, or "Online" with a clickable link when one was given
export function Place({ slot }) {
  if (slot.mode !== 'online') return <>{slot.location}</>;
  const isLink = /^https?:\/\//i.test(slot.location || '');
  return (
    <>
      Online
      {isLink && (
        <div>
          <a href={slot.location} target="_blank" rel="noreferrer">
            Join link
          </a>
        </div>
      )}
    </>
  );
}

// The success / error line every page shows after an action
export function Message({ message }) {
  if (!message || !message.text) return null;
  return (
    <p
      role={message.type === 'error' ? 'alert' : 'status'}
      className={`alert ${message.type === 'error' ? 'alert-error' : 'alert-ok'}`}
      style={{ margin: '0 0 10px' }}
    >
      {message.text}
    </p>
  );
}

// Two or three buttons that act as tabs (the selected one is dark, not greyed out)
export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'inline-flex', gap: 4 }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            className="btn-sm"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            style={active ? { background: 'var(--ink)', borderColor: 'var(--ink)', color: '#fff' } : undefined}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export const muted = { color: 'var(--muted)' };

// Text for screen readers only (e.g. the name of an empty table header)
export const srOnly = {
  position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
  overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
};

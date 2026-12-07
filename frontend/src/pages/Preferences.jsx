import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import SchedulePalBox from '../components/SchedulePalBox';
import './Preferences.css';

// Owner: M8 (req 57: advising student submits/updates scheduling preferences)
// Redesign + SchedulePal text bar: M2.
// The student describes their week in one text bar (SchedulePal), reviews the result as ranked cards,
// and saves. "Edit manually" opens the full editor, which works even when SchedulePal is unavailable.

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const SHORT = { Saturday: 'Sat', Sunday: 'Sun', Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu' };
const SLOTS = [
  { start: '08:15', end: '09:45' },
  { start: '10:00', end: '11:30' },
  { start: '11:45', end: '13:15' },
  { start: '13:45', end: '15:15' },
  { start: '15:45', end: '17:15' },
];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const CATEGORIES = {
  desiredDaysOff: { label: 'Days off', hint: 'Completely free days', kind: 'days' },
  preferredDays: { label: 'Preferred days', hint: 'Days you would like classes on', kind: 'days' },
  avoidedDays: { label: 'Avoided days', hint: 'Days you would rather keep light', kind: 'days' },
  preferredTimeRanges: { label: 'Preferred times', hint: 'Times that suit you', kind: 'times' },
  avoidedTimeRanges: { label: 'Avoided times', hint: 'Times you would rather avoid', kind: 'times' },
  preferredGroups: { label: 'Preferred groups', hint: 'Groups or tutorials', kind: 'groups' },
};
const DEFAULT_ORDER = Object.keys(CATEGORIES);

// Days that cannot share a day with each category (the same rules the save endpoint enforces).
const DAY_CONFLICTS = {
  desiredDaysOff: ['preferredDays'],
  preferredDays: ['avoidedDays', 'desiredDaysOff'],
  avoidedDays: ['preferredDays'],
};

const EMPTY = {
  desiredDaysOff: [],
  preferredDays: [],
  avoidedDays: [],
  preferredTimeRanges: [],
  avoidedTimeRanges: [],
  preferredGroups: [],
  note: '',
  priorityOrder: DEFAULT_ORDER,
  originalText: '',
  parsedByAI: false,
};

function normalise(p) {
  if (!p) return EMPTY;
  const order = (p.priorityOrder || []).filter((c) => CATEGORIES[c]);
  DEFAULT_ORDER.forEach((c) => !order.includes(c) && order.push(c));
  return {
    desiredDaysOff: p.desiredDaysOff || [],
    preferredDays: p.preferredDays || [],
    avoidedDays: p.avoidedDays || [],
    preferredTimeRanges: (p.preferredTimeRanges || []).map(({ start, end }) => ({ start, end })),
    avoidedTimeRanges: (p.avoidedTimeRanges || []).map(({ start, end }) => ({ start, end })),
    preferredGroups: p.preferredGroups || [],
    note: p.note || '',
    priorityOrder: order,
    originalText: p.originalText || '',
    parsedByAI: Boolean(p.parsedByAI),
  };
}

const fmtRange = (r) => `${r.start || '--:--'} – ${r.end || '--:--'}`;
const fmtDate = (d, withTime) =>
  new Date(d).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });

/* ---------- small pieces ---------- */

function Chip({ children, onRemove, readOnly }) {
  return (
    <span className="pf-chip">
      {children}
      {!readOnly && (
        <button type="button" className="pf-chip-x" onClick={onRemove} aria-label={`Remove ${children}`}>
          ×
        </button>
      )}
    </span>
  );
}

function DayToggles({ value, onToggle, readOnly }) {
  return (
    <div className="pf-days" role="group">
      {DAYS.map((day) => (
        <button
          key={day}
          type="button"
          className="pf-day"
          aria-pressed={value.includes(day)}
          onClick={() => onToggle(day)}
          disabled={readOnly}
          title={day}
        >
          {SHORT[day]}
        </button>
      ))}
    </div>
  );
}

function TimeEditor({ ranges, onChange, readOnly }) {
  const update = (i, field, v) => onChange(ranges.map((r, k) => (k === i ? { ...r, [field]: v } : r)));
  const addSlot = (slot) => {
    if (!ranges.some((r) => r.start === slot.start && r.end === slot.end)) onChange([...ranges, slot]);
  };
  return (
    <div className="pf-times">
      {ranges.map((r, i) => (
        <div key={i} className="pf-time-row">
          <input type="time" value={r.start} onChange={(e) => update(i, 'start', e.target.value)} disabled={readOnly} aria-label="From" />
          <span className="pf-muted">to</span>
          <input type="time" value={r.end} onChange={(e) => update(i, 'end', e.target.value)} disabled={readOnly} aria-label="To" />
          {!readOnly && (
            <button type="button" className="pf-icon-btn" onClick={() => onChange(ranges.filter((_, k) => k !== i))} aria-label="Remove time range">
              ×
            </button>
          )}
        </div>
      ))}
      {!readOnly && (
        <div className="pf-slot-row">
          <span className="pf-muted">Add a slot:</span>
          {SLOTS.map((s) => (
            <button key={s.start} type="button" className="pf-slot" onClick={() => addSlot(s)}>
              {s.start}
            </button>
          ))}
          <button type="button" className="pf-slot" onClick={() => onChange([...ranges, { start: '', end: '' }])}>
            Custom…
          </button>
        </div>
      )}
    </div>
  );
}

function GroupEditor({ groups, onChange, readOnly }) {
  const [text, setText] = useState('');
  const add = () => {
    const g = text.trim().replace(/,$/, '');
    if (g && !groups.includes(g)) onChange([...groups, g]);
    setText('');
  };
  return (
    <div className="pf-groups">
      {groups.map((g) => (
        <Chip key={g} readOnly={readOnly} onRemove={() => onChange(groups.filter((x) => x !== g))}>
          {g}
        </Chip>
      ))}
      {!readOnly && (
        <input
          className="pf-group-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder={groups.length ? 'Add another…' : 'e.g. 4 or T01, then Enter'}
          aria-label="Add a preferred group"
        />
      )}
    </div>
  );
}

/* ---------- page ---------- */

export default function Preferences() {
  const [saved, setSaved] = useState(EMPTY);
  const [draft, setDraft] = useState(EMPTY);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [deadline, setDeadline] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState(false);
  const [pal, setPal] = useState(null); // last SchedulePal answer: { unsupported, empty }

  useEffect(() => {
    api
      .get('/preferences/me')
      .then((data) => {
        const p = normalise(data.preferences);
        setSaved(p);
        setDraft(p);
        setUpdatedAt(data.preferences?.updatedAt || null);
        setDeadline(data.deadline || null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const closed = Boolean(deadline) && new Date() > new Date(deadline);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const filled = draft.priorityOrder.filter((c) => draft[c].length > 0);
  const hasAnything = filled.length > 0 || draft.note.trim().length > 0;

  const edit = (changes) => {
    setDraft((d) => ({ ...d, ...changes }));
    setMessage('');
  };

  function toggleDay(category, day) {
    setDraft((d) => {
      const on = d[category].includes(day);
      const next = { ...d, [category]: on ? d[category].filter((x) => x !== day) : [...d[category], day] };
      // Turning a day on removes it from the categories it cannot share (e.g. off vs preferred).
      if (!on) DAY_CONFLICTS[category].forEach((c) => (next[c] = next[c].filter((x) => x !== day)));
      return next;
    });
    setMessage('');
  }

  // Move a category up or down among the ones that have values.
  function move(category, dir) {
    const i = filled.indexOf(category);
    const other = filled[i + dir];
    if (!other) return;
    const order = [...draft.priorityOrder];
    const a = order.indexOf(category);
    const b = order.indexOf(other);
    [order[a], order[b]] = [order[b], order[a]];
    edit({ priorityOrder: order });
  }

  function removeValue(category, index) {
    edit({ [category]: draft[category].filter((_, k) => k !== index) });
  }

  function onPalResult(data) {
    setPal({ unsupported: data.unsupported, empty: data.empty });
    setError('');
    if (data.empty) return;
    setDraft({ ...normalise(data.proposed), originalText: data.originalText, parsedByAI: true });
    setMessage('');
  }

  function discard() {
    setDraft(saved);
    setPal(null);
    setError('');
    setMessage('');
  }

  async function save() {
    setError('');
    setMessage('');
    const ranges = [...draft.preferredTimeRanges, ...draft.avoidedTimeRanges];
    if (ranges.some((r) => !TIME.test(r.start) || !TIME.test(r.end) || r.start >= r.end)) {
      setError('Each time range needs a start and an end, with the start before the end.');
      setManual(true);
      return;
    }
    setSaving(true);
    try {
      // draft has exactly the body PUT /api/preferences/me expects (plus SchedulePal's originalText/parsedByAI).
      const data = await api.put('/preferences/me', draft);
      const p = normalise(data.preferences);
      setSaved(p);
      setDraft(p);
      setUpdatedAt(data.preferences.updatedAt);
      setPal(null);
      setMessage('Preferences saved. Your advisor can see them now.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="pf">
        <div className="pf-skeleton" style={{ width: '40%', height: 28 }} />
        <div className="pf-skeleton" style={{ height: 64, marginTop: 18 }} />
        <div className="pf-skeleton" style={{ height: 160, marginTop: 18 }} />
      </div>
    );
  }

  return (
    <div className="pf">
      <header className="pf-head">
        <div>
          <h1>Scheduling preferences</h1>
          <p className="pf-lead">
            Tell your advisor how you like your week. Preferences are followed when possible, but never override
            course requirements, prerequisites, capacity, clashes or credit-hour limits.
          </p>
        </div>
        <div className="pf-meta">
          {deadline && (
            <span className={`pf-badge ${closed ? 'is-closed' : 'is-open'}`}>
              {closed ? 'Closed' : `Open until ${fmtDate(deadline)}`}
            </span>
          )}
          {updatedAt && <span className="pf-muted">Last saved {fmtDate(updatedAt, true)}</span>}
        </div>
      </header>

      <SchedulePalBox disabled={closed} onResult={onPalResult} />

      {pal?.empty && (
        <div className="pf-notice" role="status">
          I couldn't find any scheduling preferences in that. Try mentioning days, times or groups.
        </div>
      )}
      {pal && pal.unsupported.length > 0 && (
        <div className="pf-notice is-warn" role="status">
          <strong>Not applied</strong>
          <ul>
            {pal.unsupported.map((u, i) => (
              <li key={i}>
                <span className="pf-quote">“{u.text}”</span> {u.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className={`pf-card${dirty ? ' is-dirty' : ''}`} aria-label="Your preferences">
        <div className="pf-card-head">
          <div>
            <h2>Your preferences</h2>
            <span className="pf-muted">{hasAnything ? 'Top = most important' : ''}</span>
          </div>
          <div className="pf-card-tools">
            {dirty && <span className="pf-badge is-dirty">Unsaved changes</span>}
            {!closed && (
              <button type="button" className="pf-link" onClick={() => setManual((m) => !m)} aria-expanded={manual}>
                {manual ? 'Done editing' : 'Edit manually'}
              </button>
            )}
          </div>
        </div>

        {!hasAnything && !manual && (
          <div className="pf-empty">
            <div className="pf-empty-title">No preferences yet</div>
            <p className="pf-muted">
              Describe your ideal week in the box above, or{' '}
              <button type="button" className="pf-link" onClick={() => setManual(true)} disabled={closed}>
                add them manually
              </button>
              . You get a schedule either way.
            </p>
          </div>
        )}

        {!manual && filled.length > 0 && (
          <ol className="pf-rank">
            {filled.map((category, i) => {
              const meta = CATEGORIES[category];
              return (
                <li key={category} className="pf-rank-row">
                  <span className="pf-rank-num">{i + 1}</span>
                  <div className="pf-rank-body">
                    <div className="pf-rank-label">{meta.label}</div>
                    <div className="pf-chips">
                      {draft[category].map((v, k) => (
                        <Chip key={k} readOnly={closed} onRemove={() => removeValue(category, k)}>
                          {meta.kind === 'times' ? fmtRange(v) : v}
                        </Chip>
                      ))}
                    </div>
                  </div>
                  {!closed && filled.length > 1 && (
                    <div className="pf-reorder">
                      <button type="button" className="pf-icon-btn" onClick={() => move(category, -1)} disabled={i === 0} aria-label={`Move ${meta.label} up`}>
                        ↑
                      </button>
                      <button type="button" className="pf-icon-btn" onClick={() => move(category, 1)} disabled={i === filled.length - 1} aria-label={`Move ${meta.label} down`}>
                        ↓
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {!manual && draft.note.trim() && (
          <div className="pf-note">
            <span className="pf-rank-label">Note</span>
            <p>{draft.note}</p>
          </div>
        )}

        {manual && (
          <div className="pf-editor">
            {draft.priorityOrder.map((category, i) => {
              const meta = CATEGORIES[category];
              return (
                <div key={category} className="pf-field">
                  <div className="pf-field-head">
                    <span className="pf-rank-num is-small">{i + 1}</span>
                    <div>
                      <div className="pf-rank-label">{meta.label}</div>
                      <div className="pf-muted pf-small">{meta.hint}</div>
                    </div>
                    <div className="pf-reorder">
                      <button
                        type="button"
                        className="pf-icon-btn"
                        aria-label={`Move ${meta.label} up`}
                        disabled={i === 0}
                        onClick={() => {
                          const o = [...draft.priorityOrder];
                          [o[i - 1], o[i]] = [o[i], o[i - 1]];
                          edit({ priorityOrder: o });
                        }}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="pf-icon-btn"
                        aria-label={`Move ${meta.label} down`}
                        disabled={i === draft.priorityOrder.length - 1}
                        onClick={() => {
                          const o = [...draft.priorityOrder];
                          [o[i + 1], o[i]] = [o[i], o[i + 1]];
                          edit({ priorityOrder: o });
                        }}
                      >
                        ↓
                      </button>
                    </div>
                  </div>
                  {meta.kind === 'days' && (
                    <DayToggles value={draft[category]} onToggle={(day) => toggleDay(category, day)} readOnly={closed} />
                  )}
                  {meta.kind === 'times' && (
                    <TimeEditor ranges={draft[category]} onChange={(v) => edit({ [category]: v })} readOnly={closed} />
                  )}
                  {meta.kind === 'groups' && (
                    <GroupEditor groups={draft[category]} onChange={(v) => edit({ [category]: v })} readOnly={closed} />
                  )}
                </div>
              );
            })}
            <div className="pf-field">
              <div className="pf-rank-label">Note (optional)</div>
              <textarea
                className="pf-note-input"
                rows={2}
                maxLength={500}
                value={draft.note}
                onChange={(e) => edit({ note: e.target.value })}
                disabled={closed}
                placeholder="Anything else your advisor should know"
              />
            </div>
          </div>
        )}

        {error && (
          <p className="pf-alert is-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="pf-alert is-ok" role="status">
            {message}
          </p>
        )}

        {!closed && (dirty || manual) && (
          <div className="pf-actions">
            {dirty && (
              <button type="button" className="pf-btn-ghost" onClick={discard} disabled={saving}>
                Discard changes
              </button>
            )}
            <button type="button" className="pf-btn-primary" onClick={save} disabled={!dirty || saving}>
              {saving ? 'Saving…' : 'Save preferences'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

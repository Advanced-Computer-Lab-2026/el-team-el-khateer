import { useEffect, useState } from 'react';

// Owner: M8 | Requirement 57 - advising student submits/updates scheduling preferences
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const LABELS = {
  desiredDaysOff: 'Desired days off',
  preferredDays: 'Preferred days',
  avoidedDays: 'Avoided days',
  preferredTimeRanges: 'Preferred time ranges',
  avoidedTimeRanges: 'Avoided time ranges',
  preferredGroups: 'Preferred groups',
};
const DEFAULT_ORDER = Object.keys(LABELS);

function getToken() {
  // CHECK: use the same key your login code saves the token under
  return localStorage.getItem('token');
}

function DayPicker({ label, value, onChange }) {
  const toggle = (day) =>
    onChange(value.includes(day) ? value.filter((d) => d !== day) : [...value, day]);
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      {DAYS.map((day) => (
        <label key={day} style={{ marginRight: 14 }}>
          <input type="checkbox" checked={value.includes(day)} onChange={() => toggle(day)} /> {day}
        </label>
      ))}
    </div>
  );
}

function RangeEditor({ label, ranges, onChange }) {
  const update = (i, field, v) =>
    onChange(ranges.map((r, idx) => (idx === i ? { ...r, [field]: v } : r)));
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      {ranges.map((r, i) => (
        <div key={i} style={{ marginBottom: 6 }}>
          <input type="time" value={r.start} onChange={(e) => update(i, 'start', e.target.value)} />
          {' to '}
          <input type="time" value={r.end} onChange={(e) => update(i, 'end', e.target.value)} />{' '}
          <button type="button" onClick={() => onChange(ranges.filter((_, idx) => idx !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...ranges, { start: '', end: '' }])}>
        + Add time range
      </button>
    </div>
  );
}

export default function Preferences() {
  const [form, setForm] = useState({
    preferredDays: [],
    avoidedDays: [],
    desiredDaysOff: [],
    preferredTimeRanges: [],
    avoidedTimeRanges: [],
    groupsText: '',
    note: '',
    priorityOrder: DEFAULT_ORDER,
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`${API_URL}/api/preferences/me`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Could not load preferences');
        const p = data.preferences;
        if (p) {
          setForm({
            preferredDays: p.preferredDays || [],
            avoidedDays: p.avoidedDays || [],
            desiredDaysOff: p.desiredDaysOff || [],
            preferredTimeRanges: p.preferredTimeRanges || [],
            avoidedTimeRanges: p.avoidedTimeRanges || [],
            groupsText: (p.preferredGroups || []).join(', '),
            note: p.note || '',
            priorityOrder: p.priorityOrder?.length ? p.priorityOrder : DEFAULT_ORDER,
          });
          setUpdatedAt(p.updatedAt);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const move = (index, direction) => {
    const order = [...form.priorityOrder];
    const target = index + direction;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    set('priorityOrder', order);
  };

  async function handleSave() {
    setMessage('');
    setError('');
    try {
      const res = await fetch(`${API_URL}/api/preferences/me`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`,
        },
        body: JSON.stringify({
          preferredDays: form.preferredDays,
          avoidedDays: form.avoidedDays,
          desiredDaysOff: form.desiredDaysOff,
          preferredTimeRanges: form.preferredTimeRanges,
          avoidedTimeRanges: form.avoidedTimeRanges,
          preferredGroups: form.groupsText.split(',').map((g) => g.trim()).filter(Boolean),
          note: form.note,
          priorityOrder: form.priorityOrder,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not save preferences');
      setUpdatedAt(data.preferences.updatedAt);
      setMessage('Preferences saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) return <p>Loading preferences...</p>;

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: 24 }}>
      <h1>Scheduling Preferences</h1>
      <p style={{ color: 'var(--ink-2)' }}>
        Tell your advisor how you would like your schedule to look. Preferences are not
        guaranteed and cannot override course requirements, prerequisites, capacity, clashes
        or credit-hour limits.
      </p>
      {updatedAt && (
        <p style={{ color: 'var(--ink-2)' }}>Last updated: {new Date(updatedAt).toLocaleString('en-GB')}</p>
      )}

      <DayPicker label="Desired days off" value={form.desiredDaysOff} onChange={(v) => set('desiredDaysOff', v)} />
      <DayPicker label="Preferred days" value={form.preferredDays} onChange={(v) => set('preferredDays', v)} />
      <DayPicker label="Avoided days" value={form.avoidedDays} onChange={(v) => set('avoidedDays', v)} />

      <RangeEditor label="Preferred time ranges" ranges={form.preferredTimeRanges} onChange={(v) => set('preferredTimeRanges', v)} />
      <RangeEditor label="Avoided time ranges" ranges={form.avoidedTimeRanges} onChange={(v) => set('avoidedTimeRanges', v)} />

      <div style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Preferred groups (comma separated)</div>
        <input
          style={{ width: '100%', padding: 6 }}
          value={form.groupsText}
          onChange={(e) => set('groupsText', e.target.value)}
          placeholder="e.g. T01, L02"
        />
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Note (optional)</div>
        <textarea
          style={{ width: '100%', padding: 6 }}
          rows={3}
          maxLength={500}
          value={form.note}
          onChange={(e) => set('note', e.target.value)}
        />
      </div>

      <div style={{ marginBottom: 16 }}>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>Priority (top = most important)</div>
        {form.priorityOrder.map((key, i) => (
          <div key={key} style={{ marginBottom: 4 }}>
            {i + 1}. {LABELS[key]}{' '}
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>{' '}
            <button type="button" onClick={() => move(i, 1)} disabled={i === form.priorityOrder.length - 1}>↓</button>
          </div>
        ))}
      </div>

      <button type="button" onClick={handleSave} style={{ padding: '8px 20px' }}>
        Save preferences
      </button>
      {message && <p style={{ color: 'green' }}>{message}</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
    </div>
  );
}
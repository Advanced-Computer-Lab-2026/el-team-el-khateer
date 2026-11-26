import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Owner: M6 - requirements 16 (create an academic term) and 17 (update it).

const SEASONS = ['Winter', 'Spring', 'Summer'];

const EMPTY_FORM = {
  academicYear: '', season: 'Winter',
  termStart: '', termEnd: '', teachingStart: '', teachingEnd: '',
  advisingDeadline: '', swapDeadline: '',
};

// Stored dates are ISO strings; the inputs work in the admin's local time.
const pad = (n) => String(n).padStart(2, '0');
function toInput(iso, withTime) {
  const d = new Date(iso);
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime ? `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}` : date;
}
const showDate = (iso) => new Date(iso).toLocaleDateString();
const showDateTime = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

function toForm(term) {
  return {
    academicYear: term.academicYear,
    season: term.season,
    termStart: toInput(term.termStart),
    termEnd: toInput(term.termEnd),
    teachingStart: toInput(term.teachingStart),
    teachingEnd: toInput(term.teachingEnd),
    advisingDeadline: toInput(term.advisingDeadline, true),
    swapDeadline: toInput(term.swapDeadline, true),
  };
}

// Start dates begin at 00:00 and end dates run to the end of that day.
function toPayload(form) {
  return {
    academicYear: form.academicYear.trim(),
    season: form.season,
    termStart: new Date(`${form.termStart}T00:00`).toISOString(),
    termEnd: new Date(`${form.termEnd}T23:59:59`).toISOString(),
    teachingStart: new Date(`${form.teachingStart}T00:00`).toISOString(),
    teachingEnd: new Date(`${form.teachingEnd}T23:59:59`).toISOString(),
    advisingDeadline: new Date(form.advisingDeadline).toISOString(),
    swapDeadline: new Date(form.swapDeadline).toISOString(),
  };
}

const fieldStyle = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14 };
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)' };

function Field({ label, hint, ...input }) {
  return (
    <label style={fieldStyle}>
      <span>{label}</span>
      <input required {...input} />
      {hint && <small style={{ color: 'var(--muted)' }}>{hint}</small>}
    </label>
  );
}

function Deadline({ iso }) {
  const passed = new Date() > new Date(iso);
  return (
    <>
      {showDateTime(iso)}{' '}
      <small style={{ color: passed ? '#b42318' : '#067647' }}>({passed ? 'passed' : 'open'})</small>
    </>
  );
}

export default function Terms() {
  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // editing: null = list only, 'new' = create form, otherwise the term being updated
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      setTerms(await api.get('/terms'));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openForm(term) {
    setEditing(term || 'new');
    setForm(term ? toForm(term) : EMPTY_FORM);
    setFormError('');
    setNotice('');
  }

  function closeForm() {
    setEditing(null);
    setFormError('');
  }

  const handle = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = toPayload(form);
      if (editing === 'new') {
        await api.post('/terms', payload);
        setNotice(`${payload.season} ${payload.academicYear} created.`);
      } else {
        await api.put(`/terms/${editing._id}`, payload);
        setNotice(`${payload.season} ${payload.academicYear} updated.`);
      }
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    const isNew = editing === 'new';
    return (
      <div>
        <h1>{isNew ? 'Create academic term' : `Update ${editing.season} ${editing.academicYear}`}</h1>
        <form onSubmit={submit} style={{ maxWidth: 640, background: '#fff', padding: 20, borderRadius: 6 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Field label="Academic year" name="academicYear" value={form.academicYear} onChange={handle}
              placeholder="2026-2027" pattern="\d{4}-\d{4}" title="Use the form 2026-2027" />
            <label style={fieldStyle}>
              <span>Season</span>
              <select name="season" value={form.season} onChange={handle}>
                {SEASONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>

            <Field label="Term start" type="date" name="termStart" value={form.termStart} onChange={handle} />
            <Field label="Term end" type="date" name="termEnd" value={form.termEnd} onChange={handle} min={form.termStart} />
            <Field label="Teaching start" type="date" name="teachingStart" value={form.teachingStart} onChange={handle}
              min={form.termStart} max={form.termEnd} />
            <Field label="Teaching end" type="date" name="teachingEnd" value={form.teachingEnd} onChange={handle}
              min={form.teachingStart || form.termStart} max={form.termEnd} />

            <Field label="Advising deadline" type="datetime-local" name="advisingDeadline"
              value={form.advisingDeadline} onChange={handle}
              hint="Advising-student actions are blocked after this." />
            <Field label="Whole-schedule swap deadline" type="datetime-local" name="swapDeadline"
              value={form.swapDeadline} onChange={handle}
              hint="Normal-student schedule swaps are blocked after this." />
          </div>

          {formError && <p role="alert" style={{ color: '#b42318' }}>{formError}</p>}

          <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
            <button type="submit" disabled={saving}>
              {saving ? 'Saving...' : isNew ? 'Create term' : 'Save changes'}
            </button>
            <button type="button" onClick={closeForm} disabled={saving}>Cancel</button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Academic terms</h1>
        <button onClick={() => openForm(null)}>Create term</button>
      </div>

      {notice && <p role="status" style={{ color: '#067647' }}>{notice}</p>}
      {loading && <p>Loading terms...</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
      {!loading && !error && terms.length === 0 && <p>No academic terms yet. Create the first one.</p>}

      {!loading && !error && terms.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', background: '#fff' }}>
            <thead>
              <tr>
                {['Term', 'Term dates', 'Teaching dates', 'Advising deadline', 'Swap deadline', ''].map((h) => (
                  <th key={h} style={cell}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {terms.map((t) => (
                <tr key={t._id}>
                  <td style={cell}><strong>{t.season} {t.academicYear}</strong></td>
                  <td style={cell}>{showDate(t.termStart)} – {showDate(t.termEnd)}</td>
                  <td style={cell}>{showDate(t.teachingStart)} – {showDate(t.teachingEnd)}</td>
                  <td style={cell}><Deadline iso={t.advisingDeadline} /></td>
                  <td style={cell}><Deadline iso={t.swapDeadline} /></td>
                  <td style={cell}><button onClick={() => openForm(t)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { downloadFile } from '../api/download';
import { HistoryTable } from '../components/StudentScheduleHistory';

const EMPTY = { search: '', action: '', dateFrom: '', dateTo: '' };

// Same look as the other pages (white panel, rounded controls).
const panel = { background: '#fff', padding: 16, borderRadius: 6, marginBottom: 16 };
const control = { padding: '6px 10px', borderRadius: 6, fontSize: 14, border: '1px solid var(--border-strong)', background: '#fff', color: 'var(--ink)', height: 34 };

// Dropdowns draw their own chevron so the arrow always sits inside the box (same in every browser).
const CHEVRON =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5l3 3 3-3' fill='none' stroke='%233e4c59' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")";
const selectControl = {
  ...control,
  appearance: 'none',
  WebkitAppearance: 'none',
  MozAppearance: 'none',
  paddingRight: 32,
  background: `#fff ${CHEVRON} no-repeat right 10px center`,
  cursor: 'pointer',
};
const muted = { color: 'var(--muted)', fontSize: 13 };

function Field({ label, grow, children }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: grow ? '1 1 100%' : '0 0 auto' }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>{label}</span>
      {children}
    </label>
  );
}

function Button({ variant, disabled, type = 'button', children, ...props }) {
  const look = variant === 'primary' ? { background: 'var(--ink)', borderColor: 'var(--ink)', color: '#fff' } : {};
  return (
    <button
      type={type}
      disabled={disabled}
      style={{
        ...control,
        minWidth: 84,
        fontWeight: 500,
        cursor: disabled ? 'not-allowed' : 'pointer',
        ...(disabled ? { color: 'var(--muted)', background: 'var(--surface-2)' } : look),
      }}
      {...props}
    >
      {children}
    </button>
  );
}

// The applied search and filters as a query string (shared by the list and the CSV export).
function toQuery(values) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => value && params.set(key, value));
  return params.toString();
}

// Owner: M1 - req 123 (global history of every advising student), 125 (search), 124 (filters).
export default function ScheduleHistory() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY); // what is typed or chosen
  const [applied, setApplied] = useState(EMPTY); // what the list uses
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const query = toQuery(applied);
    api
      .get(query ? `/schedule-history?${query}` : '/schedule-history')
      .then((data) => {
        if (!cancelled) {
          setEntries(data);
          setError('');
        }
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [applied]);

  const change = (name) => (e) => setForm({ ...form, [name]: e.target.value });

  // Req 126 (M6): download the entries shown below (same search and filters) as a CSV file.
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  async function exportCsv() {
    setExporting(true);
    setExportError('');
    try {
      const query = toQuery(applied);
      await downloadFile(query ? `/schedule-history/export?${query}` : '/schedule-history/export', 'schedule-history.csv');
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const filtering = Object.values(applied).some(Boolean);
  const formDirty = Object.values(form).some(Boolean);
  const canExport = !exporting && !loading && !error && entries.length > 0;

  function submit(e) {
    e.preventDefault();
    if (form.dateFrom && form.dateTo && form.dateFrom > form.dateTo) {
      setFormError('"From" date cannot be after "To" date.');
      return;
    }
    setFormError('');
    setApplied({ ...form, search: form.search.trim() });
  }

  function clearAll() {
    setForm(EMPTY);
    setApplied(EMPTY);
    setFormError('');
  }

  return (
    <div>
      <h1 style={{ marginBottom: 4 }}>Schedule history</h1>
      <p style={{ ...muted, marginTop: 0, marginBottom: 16 }}>
        Every time an advising schedule was processed or reopened, newest first.
      </p>

      {/* Req 125: search by student ID or staff member's name or GUC email. Req 124: filter by action type and date range. */}
      <form onSubmit={submit} style={panel}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <Field label="Search" grow>
            <input
              type="text"
              value={form.search}
              onChange={change('search')}
              placeholder="Student ID, staff name or email"
              style={{ ...control, width: '100%' }}
            />
          </Field>
          <Field label="Action">
            <select value={form.action} onChange={change('action')} style={{ ...selectControl, minWidth: 140 }}>
              <option value="">All actions</option>
              <option value="Processed">Processed</option>
              <option value="Reopened">Reopened</option>
            </select>
          </Field>
          <Field label="From">
            <input type="date" value={form.dateFrom} onChange={change('dateFrom')} style={control} />
          </Field>
          <Field label="To">
            <input type="date" value={form.dateTo} onChange={change('dateTo')} style={control} />
          </Field>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button type="submit" variant="primary">
              Apply
            </Button>
            <Button onClick={clearAll} disabled={!filtering && !formDirty}>
              Clear
            </Button>
          </div>
        </div>
        {formError && <p role="alert" style={{ color: '#b42318', margin: '10px 0 0' }}>{formError}</p>}
      </form>

      <div style={panel}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={muted}>
            {loading ? 'Loading...' : error ? '' : `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}${filtering ? ' match your search and filters' : ''}`}
          </span>
          {/* Req 126 (M6): download the entries shown below (same search and filters) as a CSV file. */}
          <Button
            onClick={exportCsv}
            disabled={!canExport}
            title={entries.length === 0 ? 'Nothing to export' : 'Download the entries below as a CSV file'}
          >
            {exporting ? 'Preparing...' : '↓ Export CSV'}
          </Button>
        </div>
        {exportError && <p role="alert" style={{ color: '#b42318', marginTop: 0 }}>{exportError}</p>}
        {loading && <p style={muted}>Loading schedule history...</p>}
        {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
        {!loading && !error && (
          <HistoryTable
            entries={entries}
            showStudent
            emptyText={filtering ? 'No entries match your search or filters.' : 'No schedule history yet.'}
          />
        )}
      </div>
    </div>
  );
}

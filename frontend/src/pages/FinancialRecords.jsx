import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { downloadFile } from '../api/download';

const OPTION_LABEL = { pay_now: 'Pay now', defer: 'Add to next installment' };
const STATUS_OPTIONS = ['paid', 'pending', 'failed', 'cancelled', 'refunded', 'deferred'];
const EMPTY = { search: '', dateFrom: '', dateTo: '', option: '', status: '' };

// Same look as the other pages (white panel, rounded controls, cell style, pill badges).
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
const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid var(--chip)', verticalAlign: 'top' };
const head = { ...cell, background: 'var(--surface-2)', fontWeight: 600, fontSize: 13, color: 'var(--ink-2)', whiteSpace: 'nowrap' };
const muted = { color: 'var(--muted)', fontSize: 13 };
const GREY = { background: 'var(--chip)', color: 'var(--ink-2)' };
const STATUS_COLORS = {
  paid: { background: '#d1fadf', color: '#067647' },
  pending: { background: '#fef0c7', color: '#b54708' },
  failed: { background: '#fee4e2', color: '#b42318' },
  deferred: { background: '#dbeafe', color: '#1d4ed8' },
  refunded: GREY,
  cancelled: GREY,
};

const capitalize = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');
const dateText = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-';
// 24-character ids (request ID, deferred-charge reference) are shortened; the full id shows on hover.
const isLongId = (value) => /^[0-9a-f]{24}$/i.test(String(value || ''));
function Id({ value }) {
  if (!isLongId(value)) return value || '-';
  return <span title={value}>…{String(value).slice(-8)}</span>;
}
const amountText = (r) => `${Number(r.amount).toLocaleString(undefined, { minimumFractionDigits: Number(r.amount) % 1 ? 2 : 0, maximumFractionDigits: 2 })} ${r.currency || ''}`.trim();

// The applied search and filters as a query string (shared by the list and the CSV export).
function toQuery(values) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return params.toString();
}

function Badge({ colors = GREY, children }) {
  return <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, whiteSpace: 'nowrap', ...colors }}>{children}</span>;
}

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

// Owner: M4 - req 98. M8 adds search (req 99) and filters (req 100) above the table.
// M6 adds the CSV export (req 127) and the page layout.
// Clicking a row opens /financial-records/:id (M7's details page, req 101).
export default function FinancialRecords() {
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // What the user is typing (form) and what is currently applied to the list.
  const [form, setForm] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [formError, setFormError] = useState('');

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [hovered, setHovered] = useState(null);

  const filtering = Object.values(applied).some(Boolean);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const query = toQuery(applied);
    api
      .get(query ? `/financial-records?${query}` : '/financial-records')
      .then((data) => {
        if (!cancelled) setRecords(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applied]);

  const open = (record) => navigate(`/financial-records/${record.id}`);
  const change = (name) => (e) => setForm({ ...form, [name]: e.target.value });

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

  // Req 127 (M6): download the records shown below (same search and filters) as a CSV file.
  async function exportCsv() {
    setExporting(true);
    setExportError('');
    try {
      const query = toQuery(applied);
      await downloadFile(query ? `/financial-records/export?${query}` : '/financial-records/export', 'financial-records.csv');
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const canExport = !exporting && !loading && !error && records.length > 0;

  return (
    <div>
      <h1 style={{ marginBottom: 4 }}>Financial records</h1>
      <p style={{ ...muted, marginTop: 0, marginBottom: 16 }}>
        Extra-hours payments and deferred charges, newest first. Click a record to see its details.
      </p>

      {/* Req 99: search. Req 100: filter by date, settlement option and status. */}
      <form onSubmit={submit} style={panel}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <Field label="Search" grow>
            <input
              type="text"
              value={form.search}
              onChange={change('search')}
              placeholder="Student ID, request ID, transaction or deferred-charge reference"
              style={{ ...control, width: '100%' }}
            />
          </Field>
          <Field label="From">
            <input type="date" value={form.dateFrom} onChange={change('dateFrom')} style={control} />
          </Field>
          <Field label="To">
            <input type="date" value={form.dateTo} onChange={change('dateTo')} style={control} />
          </Field>
          <Field label="Settlement option">
            <select value={form.option} onChange={change('option')} style={{ ...selectControl, minWidth: 190 }}>
              <option value="">All options</option>
              <option value="pay_now">Pay now</option>
              <option value="defer">Add to next installment</option>
            </select>
          </Field>
          <Field label="Status">
            <select value={form.status} onChange={change('status')} style={{ ...selectControl, minWidth: 140 }}>
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {capitalize(s)}
                </option>
              ))}
            </select>
          </Field>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button type="submit" variant="primary">
              Apply
            </Button>
            <Button onClick={clearAll} disabled={!filtering && !Object.values(form).some(Boolean)}>
              Clear
            </Button>
          </div>
        </div>
        {formError && <p role="alert" style={{ color: '#b42318', margin: '10px 0 0' }}>{formError}</p>}
      </form>

      <div style={panel}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <span style={muted}>
            {loading
              ? 'Loading...'
              : error
                ? ''
                : `${records.length} ${records.length === 1 ? 'record' : 'records'}${filtering ? ' match your search and filters' : ''}`}
          </span>
          <Button
            onClick={exportCsv}
            disabled={!canExport}
            title={records.length === 0 ? 'Nothing to export' : 'Download the records below as a CSV file'}
          >
            {exporting ? 'Preparing...' : '↓ Export CSV'}
          </Button>
        </div>
        {exportError && <p role="alert" style={{ color: '#b42318', marginTop: 0 }}>{exportError}</p>}

        {loading && <p style={muted}>Loading financial records...</p>}
        {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
        {!loading && !error && records.length === 0 && (
          <p style={{ ...muted, margin: 0, padding: '12px 0' }}>
            {filtering ? 'No financial records match your search or filters.' : 'No financial records yet.'}
          </p>
        )}
        {!loading && !error && records.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr>
                  <th style={head}>Student</th>
                  <th style={head}>Request</th>
                  <th style={{ ...head, textAlign: 'right' }}>Amount</th>
                  <th style={head}>Settlement option</th>
                  <th style={head}>Reference</th>
                  <th style={head}>Date</th>
                  <th style={head}>Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => open(r)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') open(r);
                    }}
                    onMouseEnter={() => setHovered(r.id)}
                    onMouseLeave={() => setHovered(null)}
                    tabIndex={0}
                    style={{ cursor: 'pointer', background: hovered === r.id ? 'var(--surface-2)' : undefined }}
                  >
                    <td style={cell}>
                      <div style={{ whiteSpace: 'nowrap' }}>{r.student ? r.student.fullName : '-'}</div>
                      {r.student && r.student.studentId && <div style={muted}>{r.student.studentId}</div>}
                    </td>
                    <td style={{ ...cell, ...muted, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                      <Id value={r.request} />
                    </td>
                    <td style={{ ...cell, textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>{amountText(r)}</td>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>{OPTION_LABEL[r.option] || r.option}</td>
                    <td style={{ ...cell, fontFamily: 'monospace', fontSize: 13, whiteSpace: 'nowrap' }}>
                      <Id value={r.reference} />
                    </td>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>{dateText(r.date)}</td>
                    <td style={cell}>
                      <Badge colors={STATUS_COLORS[r.status]}>{capitalize(r.status)}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

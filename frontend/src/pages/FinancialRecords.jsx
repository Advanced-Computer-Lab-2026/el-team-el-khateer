import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

const OPTION_LABEL = { pay_now: 'Pay now', defer: 'Add to next installment' };
const STATUS_OPTIONS = ['paid', 'pending', 'failed', 'cancelled', 'refunded', 'deferred'];
const EMPTY = { search: '', dateFrom: '', dateTo: '', option: '', status: '' };

// Owner: M4 - req 98. M8 adds search (req 99) and filters (req 100) above the table.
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

  const filtering = Object.values(applied).some(Boolean);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    Object.entries(applied).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    const query = params.toString();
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

  return (
    <div>
      <h1>Financial records</h1>

      {/* Req 99: search. Req 100: filter by date, settlement option and status. */}
      <form onSubmit={submit} style={{ marginBottom: '1rem' }}>
        <p>
          <label>
            Search{' '}
            <input
              type="text"
              value={form.search}
              onChange={change('search')}
              placeholder="Student ID, request ID, transaction or deferred-charge reference"
              style={{ width: 420, maxWidth: '100%' }}
            />
          </label>
        </p>
        <p>
          <label>
            From <input type="date" value={form.dateFrom} onChange={change('dateFrom')} />
          </label>{' '}
          <label>
            To <input type="date" value={form.dateTo} onChange={change('dateTo')} />
          </label>{' '}
          <label>
            Settlement option{' '}
            <select value={form.option} onChange={change('option')}>
              <option value="">All</option>
              <option value="pay_now">Pay now</option>
              <option value="defer">Add to next installment</option>
            </select>
          </label>{' '}
          <label>
            Status{' '}
            <select value={form.status} onChange={change('status')}>
              <option value="">All</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </p>
        {formError && <p role="alert">{formError}</p>}
        <button type="submit">Apply</button>{' '}
        <button type="button" onClick={clearAll} disabled={!filtering && !Object.values(form).some(Boolean)}>
          Clear
        </button>
      </form>

      {loading && <p>Loading financial records...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && records.length === 0 && (
        <p>{filtering ? 'No financial records match your search or filters.' : 'No financial records yet.'}</p>
      )}
      {!loading && !error && records.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Request</th>
                <th>Amount</th>
                <th>Settlement option</th>
                <th>Reference</th>
                <th>Date</th>
                <th>Status</th>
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
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                >
                  <td>
                    {r.student ? r.student.fullName : '-'}
                    {r.student && r.student.studentId ? ` (${r.student.studentId})` : ''}
                  </td>
                  <td>{r.request}</td>
                  <td>
                    {r.amount} {r.currency}
                  </td>
                  <td>{OPTION_LABEL[r.option] || r.option}</td>
                  <td>{r.reference}</td>
                  <td>{r.date ? new Date(r.date).toLocaleString() : '-'}</td>
                  <td>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
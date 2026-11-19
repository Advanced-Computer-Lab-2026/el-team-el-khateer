import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { HistoryTable } from '../components/StudentScheduleHistory';

const EMPTY = { action: '', dateFrom: '', dateTo: '' };

// Owner: M1 - req 123 (global history of every advising student). Search (125) and filters (124) are added by their branches.
export default function ScheduleHistory() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY); // what is chosen
  const [applied, setApplied] = useState(EMPTY); // what the list uses
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    Object.entries(applied).forEach(([key, value]) => value && params.set(key, value));
    const query = params.toString();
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

  return (
    <div>
      <h1>Schedule history</h1>

      {/* Req 124: filter by action type and date range */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (form.dateFrom && form.dateTo && form.dateFrom > form.dateTo) {
            setFormError('"From" date cannot be after "To" date.');
            return;
          }
          setFormError('');
          setApplied(form);
        }}
        style={{ marginBottom: '1rem' }}
      >
        <label>
          Action{' '}
          <select value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })}>
            <option value="">All</option>
            <option value="Processed">Processed</option>
            <option value="Reopened">Reopened</option>
          </select>
        </label>{' '}
        <label>
          From{' '}
          <input type="date" value={form.dateFrom} onChange={(e) => setForm({ ...form, dateFrom: e.target.value })} />
        </label>{' '}
        <label>
          To{' '}
          <input type="date" value={form.dateTo} onChange={(e) => setForm({ ...form, dateTo: e.target.value })} />
        </label>{' '}
        <button type="submit">Apply filters</button>{' '}
        <button
          type="button"
          onClick={() => {
            setForm(EMPTY);
            setApplied(EMPTY);
            setFormError('');
          }}
        >
          Clear filters
        </button>
        {formError && <p role="alert">{formError}</p>}
      </form>
      {loading && <p>Loading schedule history...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && <HistoryTable entries={entries} showStudent />}
    </div>
  );
}

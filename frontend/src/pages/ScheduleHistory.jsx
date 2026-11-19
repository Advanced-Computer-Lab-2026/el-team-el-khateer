import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { HistoryTable } from '../components/StudentScheduleHistory';

// Owner: M1 - req 123 (global history of every advising student). Search (125) and filters (124) are added by their branches.
export default function ScheduleHistory() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState(''); // what is typed
  const [appliedSearch, setAppliedSearch] = useState(''); // what the list uses

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get(appliedSearch ? `/schedule-history?search=${encodeURIComponent(appliedSearch)}` : '/schedule-history')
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
  }, [appliedSearch]);

  return (
    <div>
      <h1>Schedule history</h1>

      {/* Req 125: search by student ID or staff member's name or GUC email */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAppliedSearch(search.trim());
        }}
        style={{ marginBottom: '1rem' }}
      >
        <label>
          Search{' '}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Student ID, staff name or email"
          />
        </label>{' '}
        <button type="submit">Search</button>{' '}
        <button
          type="button"
          onClick={() => {
            setSearch('');
            setAppliedSearch('');
          }}
        >
          Clear
        </button>
      </form>
      {loading && <p>Loading schedule history...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && <HistoryTable entries={entries} showStudent />}
    </div>
  );
}

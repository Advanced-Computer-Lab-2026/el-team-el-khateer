import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { HistoryTable } from '../components/StudentScheduleHistory';

// Owner: M1 - req 123 (global history of every advising student). Search (125) and filters (124) are added by their branches.
export default function ScheduleHistory() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get('/schedule-history')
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
  }, []);

  return (
    <div>
      <h1>Schedule history</h1>
      {loading && <p>Loading schedule history...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && <HistoryTable entries={entries} showStudent />}
    </div>
  );
}

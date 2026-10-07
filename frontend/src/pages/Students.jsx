import { useEffect, useState } from 'react';
import { api } from '../api/client';
import StudentTable from '../components/StudentTable';

// Owner: M4 - requirements 6, 7, 8.
export default function Students() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await api.get('/students');
        if (!cancelled) setStudents(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <h1>Students</h1>
      {loading && <p>Loading students...</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && <StudentTable students={students} />}
    </div>
  );
}
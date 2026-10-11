import { useEffect, useState } from 'react';
import { api } from '../api/client';
import ScheduleView from '../components/schedule/ScheduleView';
import ScheduleActions from '../components/schedule/ScheduleActions';

// Owner: M9 - requirement 31: a student views, downloads and prints their own weekly schedule.
export default function Schedule() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/schedule/me')
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  if (error) {
    return (
      <div>
        <h1>My schedule</h1>
        <p>{error}</p>
      </div>
    );
  }
  if (!data) return <p>Loading your schedule...</p>;

  return <ScheduleView data={data} title="My schedule" actions={<ScheduleActions basePath="/schedule/me" />} />;
}

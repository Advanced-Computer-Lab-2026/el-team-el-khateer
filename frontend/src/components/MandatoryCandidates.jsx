// Owner: M10 - Requirement 61 - failed and unattended courses as mandatory-course candidates.
// Shown to advisors and coordinators only.
import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function MandatoryCandidates({ studentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!studentId) return;
    setData(null);
    setError('');
    api
      .get(`/history/${encodeURIComponent(studentId)}/mandatory-candidates`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [studentId]);

  if (error) {
    return (
      <section className="panel">
        <h3>Mandatory-course candidates</h3>
        <p>{error}</p>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="panel">
        <h3>Mandatory-course candidates</h3>
        <p>Loading mandatory-course candidates...</p>
      </section>
    );
  }

  const candidates = [...data.failed, ...data.unattended];

  return (
    <section className="panel">
      <h3>Mandatory-course candidates</h3>
      <p>
        Failed and unattended courses are mandatory unless an approved removal applies.
      </p>

      {candidates.length === 0 ? (
        <p>No failed or unattended courses.</p>
      ) : (
        <>
          <p>
            <strong>Failed:</strong> {data.failed.length} | <strong>Unattended:</strong>{' '}
            {data.unattended.length} | <strong>Total Hours:</strong> {data.totalHours}
          </p>
          <table>
            <thead>
              <tr>
                <th>Reason</th>
                <th>Semester</th>
                <th>Course</th>
                <th>Name</th>
                <th>Type</th>
                <th>Credit Hours</th>
                <th>Last Grade</th>
                <th>Last Term</th>
                <th>Offering Seasons</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((course) => (
                <tr key={course._id}>
                  <td>{course.reason === 'failed' ? 'Failed' : 'Unattended'}</td>
                  <td>{course.recommendedSemester ?? 'N/A'}</td>
                  <td>{course.code}</td>
                  <td>{course.name}</td>
                  <td>{course.type}</td>
                  <td>{course.creditHours}</td>
                  <td>{course.lastGrade ?? '—'}</td>
                  <td>{course.lastTerm ?? '—'}</td>
                  <td>{course.offeringSeasons.join(', ') || 'N/A'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

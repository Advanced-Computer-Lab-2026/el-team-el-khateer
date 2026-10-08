import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function Transcript() {
  const { user } = useAuth();

  const [academicYear, setAcademicYear] = useState('2025-2026');
  const [transcript, setTranscript] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadTranscript(year) {
    if (!user?.studentId) {
      setError('No student ID found for the logged-in user.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const data = await api.get(
        `/transcript/${user.studentId}?academicYear=${encodeURIComponent(year)}`
      );

      setTranscript(data);
    } catch (err) {
      setTranscript(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.studentId) {
      loadTranscript(academicYear);
    }
  }, [user]);

  function handleYearChange(event) {
    const year = event.target.value;
    setAcademicYear(year);
    loadTranscript(year);
  }

  async function downloadPdf() {
    if (!user?.studentId) {
      setError('No student ID found for the logged-in user.');
      return;
    }

    try {
      setError('');

      const token = localStorage.getItem('token');

      const response = await fetch(
        `/api/history/${user.studentId}/transcript-pdf?academicYear=${encodeURIComponent(
          academicYear
        )}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          data.message || 'Failed to download transcript PDF'
        );
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = `transcript-${user.studentId}-${academicYear}.pdf`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="topbar">
        <div>
          <h1>Transcript</h1>
          <p>View your transcript for a selected academic year.</p>
        </div>
      </div>

      <section>
        <label htmlFor="academic-year">
          <strong>Academic Year:</strong>
        </label>

        <select
          id="academic-year"
          value={academicYear}
          onChange={handleYearChange}
        >
          <option value="2025-2026">2025-2026</option>
          <option value="2026-2027">2026-2027</option>
          <option value="2027-2028">2027-2028</option>
        </select>

        <button type="button" onClick={downloadPdf}>
          Download Transcript PDF
        </button>
      </section>

      {loading && <p>Loading transcript...</p>}

      {error && <p>{error}</p>}

      {!loading && !error && transcript && (
        <div>
          <section>
            <h2>Student Information</h2>

            <p>
              <strong>Name:</strong> {transcript.student.fullName}
            </p>

            <p>
              <strong>Student ID:</strong> {transcript.student.studentId}
            </p>

            <p>
              <strong>Major:</strong> {transcript.student.major}
            </p>

            <p>
              <strong>Academic Year:</strong> {transcript.academicYear}
            </p>

            <p>
              <strong>Total Credit Hours:</strong>{' '}
              {transcript.totalCreditHours}
            </p>
          </section>

          <section>
            <h2>Transcript</h2>

            {transcript.terms.length === 0 ? (
              <p>No transcript records found for this academic year.</p>
            ) : (
              transcript.terms.map((term) => (
                <div key={term.season}>
                  <h3>{term.season}</h3>

                  <table>
                    <thead>
                      <tr>
                        <th>Course</th>
                        <th>Name</th>
                        <th>Credit Hours</th>
                        <th>Grade</th>
                        <th>Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {term.courses.map((course) => (
                        <tr key={`${term.season}-${course.code}`}>
                          <td>{course.code}</td>
                          <td>{course.name}</td>
                          <td>{course.creditHours}</td>
                          <td>{course.grade}</td>
                          <td>{course.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
}
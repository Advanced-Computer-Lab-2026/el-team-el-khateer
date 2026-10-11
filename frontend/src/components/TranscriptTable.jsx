// Owner: M10 - Requirements 55, 56 - Transcript of one attended academic year + PDF download.
// Used on the Transcript page (students) and the Academic History page (advisors, coordinators).
import { useEffect, useState } from 'react';
import { api } from '../api/client';

export default function TranscriptTable({ studentId }) {
  const [academicYear, setAcademicYear] = useState('');
  const [transcript, setTranscript] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Without a year the API answers with the latest attended year and the list of attended years.
  async function loadTranscript(year) {
    setLoading(true);
    setError('');

    try {
      const query = year ? `?academicYear=${encodeURIComponent(year)}` : '';
      const data = await api.get(`/transcript/${encodeURIComponent(studentId)}${query}`);
      setTranscript(data);
      setAcademicYear(data.academicYear || '');
    } catch (err) {
      setTranscript(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!studentId) return;
    setTranscript(null);
    setAcademicYear('');
    loadTranscript('');
  }, [studentId]);

  async function downloadPdf() {
    try {
      setError('');

      const token = localStorage.getItem('token');
      const response = await fetch(
        `/api/history/${encodeURIComponent(studentId)}/transcript-pdf?academicYear=${encodeURIComponent(academicYear)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to download transcript PDF');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.download = `transcript-${studentId}-${academicYear}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!studentId) return null;

  const attendedYears = transcript?.attendedYears || [];

  return (
    <section>
      <h2>Transcript</h2>

      {error && <p>{error}</p>}
      {loading && !transcript && <p>Loading transcript...</p>}

      {transcript && attendedYears.length === 0 && <p>No attended academic years yet.</p>}

      {transcript && attendedYears.length > 0 && (
        <>
          <p>
            <label htmlFor="academic-year">
              <strong>Academic Year:</strong>{' '}
            </label>
            <select
              id="academic-year"
              value={academicYear}
              onChange={(e) => loadTranscript(e.target.value)}
            >
              {attendedYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>{' '}
            <button type="button" onClick={downloadPdf}>
              Download Transcript PDF
            </button>
          </p>

          <p>
            <strong>Total Credit Hours:</strong> {transcript.totalCreditHours}
          </p>

          {transcript.terms.map((term) => (
            <div key={term.season}>
              <h3>
                {term.season} {transcript.academicYear} ({term.creditHours} credit hours)
              </h3>

              <table>
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Name</th>
                    <th>Credit Hours</th>
                    <th>Grade</th>
                    <th>First Makeup</th>
                    <th>Second Makeup</th>
                    <th>Final Grade</th>
                    <th>Result</th>
                  </tr>
                </thead>

                <tbody>
                  {term.courses.map((course) => (
                    <tr key={course.code}>
                      <td>{course.code}</td>
                      <td>{course.name}</td>
                      <td>{course.creditHours}</td>
                      <td>{course.grade}</td>
                      <td>{course.firstMakeupGrade || '—'}</td>
                      <td>{course.secondMakeupGrade || '—'}</td>
                      <td>{course.finalGrade}</td>
                      <td>{course.result}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

// Owner: M10 - Requirements 55, 56 - Transcript of one attended academic year + PDF download.
// Used on the Transcript page (students) and the Academic History page (advisors, coordinators).
import { useEffect, useState } from 'react';
import { api } from '../api/client';

// Result text -> pill colour (Passed / Failed / anything else, e.g. In progress)
function resultClass(result = '') {
  const r = String(result).toLowerCase();
  if (r.includes('fail')) return 'pill pill-bad';
  if (r.includes('pass')) return 'pill pill-ok';
  return 'pill pill-muted';
}

export default function TranscriptTable({ studentId, showTitle = true }) {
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
      {showTitle && <h2>Transcript</h2>}

      {error && <p>{error}</p>}
      {loading && !transcript && <p>Loading transcript...</p>}

      {transcript && attendedYears.length === 0 && <p>No attended academic years yet.</p>}

      {transcript && attendedYears.length > 0 && (
        <>
          <div className="toolbar">
            <label htmlFor="academic-year">Academic year</label>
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
            </select>
            <span className="chip-stat">
              Total credit hours <strong>{transcript.totalCreditHours}</strong>
            </span>
            <button type="button" onClick={downloadPdf} style={{ marginLeft: 'auto' }}>
              Download Transcript PDF
            </button>
          </div>

          {transcript.terms.map((term) => (
            <div key={term.season} className="term-card">
              <div className="term-head">
                <h3>
                  {term.season} {transcript.academicYear}
                </h3>
                <span className="chip-stat">{term.creditHours} credit hours</span>
              </div>

              <table style={{ width: '100%' }}>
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
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{course.code}</td>
                      <td>{course.name}</td>
                      <td>{course.creditHours}</td>
                      <td>{course.grade}</td>
                      <td>{course.firstMakeupGrade || '—'}</td>
                      <td>{course.secondMakeupGrade || '—'}</td>
                      <td>{course.finalGrade}</td>
                      <td><span className={resultClass(course.result)}>{course.result}</span></td>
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

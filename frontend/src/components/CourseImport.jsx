import { useState } from 'react';
import { api } from '../api/client';

// Owner: M7 - requirement 128: import courses from a CSV file. All or nothing: if any row is invalid,
// nothing is imported and the row-level errors are listed so the file can be corrected.

const COLUMNS = [
  'course code', 'name', 'credit hours', 'course type', 'faculty/major',
  'recommended semester', 'offering season', 'prerequisites',
];

const SAMPLE_CSV = [
  COLUMNS.join(','),
  'CSEN 101,Introduction to Computer Science,6,core,CS|DMET,1,Winter,none',
  'CSEN 202,Data Structures,6,core,CS|DMET,CS:2|DMET:3,Winter|Spring,CSEN 101',
  'HUMA 101,Academic Writing,3,huma,MET,1,Winter|Spring|Summer,none',
].join('\r\n') + '\r\n';

const cell = { textAlign: 'left', padding: '6px 10px', borderBottom: '1px solid #e3b49b', fontSize: 13 };

function downloadSample() {
  const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'course-import-template.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function CourseImport({ onComplete }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null); // { imported, updated }
  const [failure, setFailure] = useState(null); // { message, missingColumns, errors }

  function handleFileChange(e) {
    setFile(e.target.files[0] || null);
    setResult(null);
    setFailure(null);
  }

  async function handleUpload() {
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);

    setLoading(true);
    setResult(null);
    setFailure(null);
    try {
      const data = await api.post('/courses/import', formData);
      setResult(data);
      if (onComplete) onComplete();
    } catch (err) {
      const data = err.data || {};
      setFailure({
        message: err.message,
        missingColumns: data.missingColumns || [],
        errors: data.errors || [],
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="import-box">
      <h3 style={{ marginTop: 0 }}>Import courses from CSV</h3>
      <p style={{ fontSize: '0.9rem', color: 'var(--muted)' }}>
        The first row must be a header with these columns: <strong>{COLUMNS.join(', ')}</strong>.
        Course type is core, elective or huma. Faculty/major is CS, DMET, MET or BOTH. Use "CS:2|DMET:3" in
        recommended semester when the semester differs per major. Separate several seasons or prerequisites with "|".
        New course codes are created and existing ones are updated. If any row is invalid, nothing is imported.
      </p>
      <div className="import-actions">
        <button type="button" onClick={downloadSample}>Download sample CSV</button>
        <input type="file" accept=".csv,text/csv" onChange={handleFileChange} aria-label="CSV file" />
        <button type="button" className="btn-primary" onClick={handleUpload} disabled={loading || !file}>
          {loading ? 'Importing...' : 'Upload and import'}
        </button>
      </div>

      {result && (
        <div role="status" style={{ padding: 10, backgroundColor: '#e3f2dc', borderRadius: 8, border: '1px solid #b9d9ae' }}>
          <strong style={{ color: '#2e7d32' }}>{result.message}</strong>
        </div>
      )}

      {failure && (
        <div role="alert" style={{ padding: 10, backgroundColor: '#f8e1d6', borderRadius: 8, border: '1px solid #e3b49b', color: '#9a2f17' }}>
          <strong>{failure.message}</strong>
          {failure.missingColumns.length > 0 && (
            <p style={{ margin: '6px 0 0' }}>Missing columns: {failure.missingColumns.join(', ')}</p>
          )}
          {failure.errors.length > 0 && (
            <div style={{ overflowX: 'auto', marginTop: 8 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', background: 'var(--card)', color: 'var(--ink)' }}>
                <thead>
                  <tr>
                    {['Row', 'Course', 'Field', 'Problem'].map((h) => <th key={h} style={cell}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {failure.errors.map((e, i) => (
                    <tr key={i}>
                      <td style={cell}>{e.row}</td>
                      <td style={cell}>{e.code || '-'}</td>
                      <td style={cell}>{e.field || '-'}</td>
                      <td style={cell}>{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

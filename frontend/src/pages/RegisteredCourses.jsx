import { useEffect, useState } from 'react';
import { api } from '../api/client';
import RegisteredCourseRow from '../components/schedule/RegisteredCourseRow';
import CourseDetailsPopup from '../components/schedule/CourseDetailsPopup';
import { cell, table, MUTED } from '../components/schedule/styles';

// Owner: M9 - requirements 32, 33: registered courses with credit hours, total, and each course's sections.
export default function RegisteredCourses() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    api
      .get('/schedule/me/courses')
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div>
      <h1>Registered courses</h1>
      {error && <p>{error}</p>}
      {!error && !data && <p>Loading your courses...</p>}
      {data && (
        <>
          <p style={{ color: MUTED }}>{data.term} · Select a course to see its lecture, lab and tutorial times.</p>
          {data.courses.length === 0 ? (
            <p>You have no registered courses.</p>
          ) : (
            <div style={{ overflowX: 'auto', maxWidth: 760 }}>
              <table style={table}>
                <thead>
                  <tr>
                    <th style={cell}>Code</th>
                    <th style={cell}>Course</th>
                    <th style={{ ...cell, textAlign: 'right' }}>Credit hours</th>
                  </tr>
                </thead>
                <tbody>
                  {data.courses.map((c) => (
                    <RegisteredCourseRow key={c.courseId} course={c} onSelect={setSelected} />
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td style={{ ...cell, borderBottom: 'none', fontWeight: 600 }} colSpan={2}>Total credit hours</td>
                    <td style={{ ...cell, borderBottom: 'none', fontWeight: 600, textAlign: 'right' }}>{data.totalCreditHours}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}

      {selected && <CourseDetailsPopup course={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

// Owner: M10 - Requirements 55, 56 - a student's transcript.
// Students open their own (/transcript). Advisors and coordinators open an advising student's
// from the "View transcript" button on the Academic history page (/student-transcript?studentId=...).
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import TranscriptTable from '../components/TranscriptTable';

export default function Transcript() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const isStudent = user?.role === 'student';
  const studentId = isStudent ? user?.studentId : searchParams.get('studentId');
  const historyLink = studentId ? `/academic-history?studentId=${encodeURIComponent(studentId)}` : '/academic-history';

  return (
    <div>
      <h2>Transcript</h2>
      <p style={{ color: 'var(--muted)' }}>
        {isStudent
          ? 'Select an attended academic year to view its transcript.'
          : studentId
            ? `Transcript of ${studentId}. Select an attended academic year to view it.`
            : 'Open a student from the Academic history page to see their transcript.'}
      </p>
      {!isStudent && (
        <p><Link to={historyLink}>← Back to academic history</Link></p>
      )}

      {studentId ? (
        <TranscriptTable studentId={studentId} showTitle={false} />
      ) : (
        isStudent && <p>No student ID found for the logged-in user.</p>
      )}
    </div>
  );
}

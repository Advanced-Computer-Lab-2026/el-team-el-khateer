// Owner: M10 - Requirements 55, 56 - a student's own transcript.
// Advisors and coordinators open a student's transcript from the Academic History page.
import { useAuth } from '../context/AuthContext';
import TranscriptTable from '../components/TranscriptTable';

export default function Transcript() {
  const { user } = useAuth();

  return (
    <div>
      <h2>Transcript</h2>
      <p style={{ color: 'var(--muted)' }}>Select an attended academic year to view its transcript.</p>

      {user?.studentId ? (
        <TranscriptTable studentId={user.studentId} showTitle={false} />
      ) : (
        <p>No student ID found for the logged-in user.</p>
      )}
    </div>
  );
}

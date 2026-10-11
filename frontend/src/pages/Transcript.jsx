// Owner: M10 - Requirements 55, 56 - a student's own transcript.
// Advisors and coordinators open a student's transcript from the Academic History page.
import { useAuth } from '../context/AuthContext';
import TranscriptTable from '../components/TranscriptTable';

export default function Transcript() {
  const { user } = useAuth();

  return (
    <div>
      <div className="topbar">
        <div>
          <h1>Transcript</h1>
          <p>Select an attended academic year to view its transcript.</p>
        </div>
      </div>

      {user?.studentId ? (
        <TranscriptTable studentId={user.studentId} />
      ) : (
        <p>No student ID found for the logged-in user.</p>
      )}
    </div>
  );
}

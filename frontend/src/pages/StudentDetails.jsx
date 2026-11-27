import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import AccountStatusButton from '../components/AccountStatusButton';
import AdvisorSelect from '../components/AdvisorSelect';
import PreferencesPanel from '../components/PreferencesPanel';
import MandatoryCandidates from '../components/MandatoryCandidates';
import StudentExtraHours from '../components/extraHours/StudentExtraHours'; // M3 - req 95
import StudentScheduleHistory from '../components/StudentScheduleHistory'; // M1 - req 123
import AdvisingInfoPanel from '../components/AdvisingInfoPanel'; // M4 - req 59

export default function StudentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Advisors come from the Advising Students list; coordinators and administrators from Students
  const back =
    user?.role === 'advisor'
      ? { path: '/advising-students', label: 'Back to Advising Students' }
      : { path: '/students', label: 'Back to Students' };

  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function loadStudent() {
      try {
        setLoading(true);

        const data = await api.get(
          `/advising-students/${encodeURIComponent(id)}`
        );

        if (cancelled) return;

        setStudent(data);
        setError('');
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadStudent();

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return <p>Loading student details...</p>;
  }

  if (error) {
    return (
      <div>
        <h1>Student Details</h1>
        <p role="alert">{error}</p>
        <button type="button" onClick={() => navigate(back.path)}>
          {back.label}
        </button>
      </div>
    );
  }

  if (!student) {
    return <p>Student not found.</p>;
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate(back.path)}
        style={{ marginBottom: '0.5rem' }}
      >
        ← {back.label}
      </button>

      <h1>Student Details</h1>

      <section className="info-card">
        <h2>{student.fullName}</h2>
        <div className="info-grid">

        <p>
        <strong>Student ID:</strong> {student.studentId}
        </p>

        <p>
        <strong>GUC Email:</strong> {student.email}
        </p>

        <p>
        <strong>Student Type:</strong> {student.studentType}
        </p>

        <p>
        <strong>Faculty:</strong> {student.faculty || '—'}
        </p>

        <p>
        <strong>Major:</strong> {student.major || '—'}
        </p>

        <p>
        <strong>Current Semester:</strong> {student.currentSemester || '—'}
        </p>

        <p>
        <strong>Study Group:</strong> {student.studyGroup || '—'}
        </p>

        <p>
        <strong>GPA:</strong> {student.gpa ?? '—'}
        </p>

        <p>
        <strong>Academic Standing:</strong> {student.academicStanding || '—'}
        </p>

        <p>
        <strong>Probation Count:</strong> {student.probationCount ?? 0}
        </p>

        <p>
        <strong>Consecutive Probation Semesters:</strong>{' '}
        {student.consecutiveProbationSemesters ?? 0}
        </p>

        <p>
        <strong>Assigned Advisor:</strong>{' '}
        {student.advisor ? student.advisor.fullName : '—'}
        </p>

        <p>
        <strong>Advisor Email:</strong>{' '}
        {student.advisor ? student.advisor.email : '—'}
        </p>

        <p>
        <strong>Workflow Status:</strong> {student.workflowStatus}
        </p>

        <p>
        <strong>Blocking Step:</strong> {student.blockingStep}
        </p>

        <p>
        <strong>Last Update:</strong>{' '}
        {student.lastUpdate
          ? new Date(student.lastUpdate).toLocaleString()
          : '—'}
        </p>
        </div>
      </section>

      <AccountStatusButton
        user={student}
        onChanged={(updated) =>
          setStudent((s) => ({
            ...s,
            isActive: updated.isActive,
          }))
        }
      />

      <AdvisorSelect
        student={student}
        onChanged={(advisor) => setStudent((s) => ({ ...s, advisor }))}
      />
            {(user?.role === 'advisor' || user?.role === 'coordinator') &&
        student.studentType === 'advising' && (
          <button
            type="button"
            onClick={() => navigate(`/schedule-builder/${student._id}`)}
            style={{ marginTop: '0.5rem' }}
          >
            Open schedule builder
          </button>
        )}
      {/* M2 | Req 83 - only the student's own advisor can request extra hours (checked by the server too) */}
      {user?.role === 'advisor' &&
        student.studentType === 'advising' &&
        String(student.advisor?._id || student.advisor) === String(user._id || user.id) && (
          <button
            type="button"
            onClick={() => navigate(`/extra-hours/new/${student._id}`)}
            style={{ marginTop: '0.5rem', marginLeft: '0.5rem' }}
          >
            Request extra hours
          </button>
        )}
      {/* M3 | Req 108 - only the student's own advisor can request an exit exam (checked by the server too) */}
      {user?.role === 'advisor' &&
        student.studentType === 'advising' &&
        String(student.advisor?._id || student.advisor) === String(user._id || user.id) && (
          <button
            type="button"
            onClick={() => navigate(`/exit-exam-request/${student._id}`)}
            style={{ marginTop: '0.5rem', marginLeft: '0.5rem' }}
          >
            Request exit exam
          </button>
        )}
      {/* M4 | Req 59 - advising reasons, credit-hour allowance, schedule status, bachelor-project eligibility */}
      {student.studentType === 'advising' &&
        ['advisor', 'coordinator', 'administrator'].includes(user?.role) && (
          <AdvisingInfoPanel studentId={student.studentId} />
        )}
      {/* M10 | Reqs 103-106 - only the student's own advisor can create a graduation plan (checked by the server too) */}
      {user?.role === 'advisor' &&
        student.studentType === 'advising' &&
        String(student.advisor?._id || student.advisor) === String(user._id || user.id) && (
          <button
            type="button"
            onClick={() => navigate(`/graduation-plan-builder/${student._id}`)}
            style={{ marginTop: '0.5rem', marginLeft: '0.5rem' }}
          >
            Create graduation plan
          </button>
        )}
      <StudentExtraHours student={student} /> {/* M3 - req 95: extra-hours status and history */}
      <PreferencesPanel studentId={student._id} />
      <MandatoryCandidates studentId={student.studentId} />
      {(user?.role === 'coordinator' || user?.role === 'administrator') && <StudentScheduleHistory studentId={student._id} />} {/* M1 - req 123 */}
    </div>
  );

}

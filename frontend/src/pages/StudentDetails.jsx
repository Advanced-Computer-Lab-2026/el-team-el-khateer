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
import Section from '../components/Section';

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

  const isAdvising = student.studentType === 'advising';
  const ownAdvisor =
    user?.role === 'advisor' && isAdvising && String(student.advisor?._id || student.advisor) === String(user._id || user.id);
  const staff = ['advisor', 'coordinator', 'administrator'].includes(user?.role);
  const initials = (student.fullName || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const dash = (v) => (v === undefined || v === null || v === '' ? '—' : v);

  const info = [
    ['Student ID', student.studentId],
    ['GUC email', student.email],
    ['Student type', isAdvising ? 'Advising student' : 'Normal student'],
    ['Faculty', dash(student.faculty)],
    ['Major', dash(student.major)],
    ['Current semester', dash(student.currentSemester)],
    ['Study group', dash(student.studyGroup)],
    ['GPA', dash(student.gpa)],
    ['Academic standing', dash(student.academicStanding)],
    ['Probation count', student.probationCount ?? 0],
    ['Consecutive probation semesters', student.consecutiveProbationSemesters ?? 0],
  ];
  const workflow = [
    ['Assigned advisor', student.advisor ? student.advisor.fullName : '—'],
    ['Advisor email', student.advisor ? student.advisor.email : '—'],
    ['Workflow status', dash(student.workflowStatus)],
    ['Blocking step', dash(student.blockingStep)],
    ['Last update', student.lastUpdate ? new Date(student.lastUpdate).toLocaleString() : '—'],
  ];
  const Facts = ({ rows }) => (
    <dl className="dl dl-grid">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );

  const canBuildSchedule = (user?.role === 'advisor' || user?.role === 'coordinator') && isAdvising;
  const hasSchedulingActions = canBuildSchedule || ownAdvisor;

  return (
    <div className="sections student-details">
      <section className="section profile-hero">
        <span className="avatar avatar-xl" aria-hidden="true">{initials}</span>
        <div>
          <h1 className="profile-name">{student.fullName}</h1>
          <p className="profile-sub">{isAdvising ? 'Advising student' : 'Normal student'} · {student.studentId} · {student.email}</p>
        </div>
        <div className="hero-chips">
          {student.workflowStatus && <span className="hero-chip">{student.workflowStatus}</span>}
          {student.isActive === false && <span className="hero-chip hero-chip-warn">Deactivated</span>}
        </div>
      </section>

      <Section title="Student information"><Facts rows={info} /></Section>

      <Section title="Advisor and account">
        <Facts rows={workflow} />
        <div className="subs">
          <div className="sub"><AdvisorSelect student={student} onChanged={(advisor) => setStudent((s) => ({ ...s, advisor }))} /></div>
          <div className="sub">
            <AccountStatusButton
              user={student}
              onChanged={(updated) => setStudent((s) => ({ ...s, isActive: updated.isActive }))}
            />
          </div>
        </div>
      </Section>

      <Section
          title="Scheduling"
          actions={
            hasSchedulingActions && (
              <div className="section-actions">
                {canBuildSchedule && (
                  <button type="button" className="btn-primary" onClick={() => navigate(`/schedule-builder/${student._id}`)}>
                    Open schedule builder
                  </button>
                )}
                {/* M10 | Reqs 103-106 - only the student's own advisor can create a graduation plan (checked by the server too) */}
                {ownAdvisor && (
                  <button type="button" onClick={() => navigate(`/graduation-plan-builder/${student._id}`)}>
                    Create graduation plan
                  </button>
                )}
              </div>
            )
          }
        >
          <div className="subs">
            {/* M4 | Req 59 - advising reasons, credit-hour allowance, schedule status, bachelor-project eligibility */}
            {isAdvising && staff && <div className="sub"><AdvisingInfoPanel studentId={student.studentId} /></div>}
            <div className="sub"><PreferencesPanel studentId={student._id} /></div>
            <div className="sub"><MandatoryCandidates studentId={student.studentId} /></div>
            {(user?.role === 'coordinator' || user?.role === 'administrator') && (
              <div className="sub"><StudentScheduleHistory studentId={student._id} /></div> /* M1 - req 123 */
            )}
          </div>
        </Section>

      <Section
        title="Requests"
        actions={
          ownAdvisor && (
            <div className="section-actions">
              {/* M2 | Req 83 - only the student's own advisor can request extra hours (checked by the server too) */}
              <button type="button" onClick={() => navigate(`/extra-hours/new/${student._id}`)}>Request extra hours</button>
              {/* M3 | Req 108 - only the student's own advisor can request an exit exam (checked by the server too) */}
              <button type="button" onClick={() => navigate(`/exit-exam-request/${student._id}`)}>Request exit exam</button>
            </div>
          )
        }
      >
        <div className="subs">
          <div className="sub"><StudentExtraHours student={student} /></div> {/* M3 - req 95: extra-hours status and history */}
        </div>
      </Section>
    </div>
  );
}

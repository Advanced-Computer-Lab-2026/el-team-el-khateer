import WeeklyCalendar from './WeeklyCalendar';
import ScheduleStatus from './ScheduleStatus';
import { MUTED } from './styles';

// Owner: M9. Student info, the schedule status underneath it (advising students only), then the
// weekly calendar. `data` is the response of GET /schedule/me or /schedule/students/:studentId.
// `actions` (optional) is shown in the top-right corner, e.g. <ScheduleActions />.
export default function ScheduleView({ data, title, actions }) {
  const { student } = data;
  const details = [
    student.studentId,
    student.major && `${student.major}${student.currentSemester ? `, semester ${student.currentSemester}` : ''}`,
    data.group && `Group ${data.group}`,
    data.term,
  ].filter(Boolean);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          {title && <h1 style={{ margin: '0 0 8px' }}>{title}</h1>}
          <p style={{ margin: 0 }}>
            <strong>{student.fullName}</strong>
            <span style={{ color: MUTED }}> · {details.join(' · ')}</span>
          </p>
          {data.status && (
            <p style={{ margin: '8px 0 0' }}>
              <strong>Status:</strong> <ScheduleStatus status={data.status} label={data.statusLabel} />
            </p>
          )}
        </div>
        {actions}
      </div>
      <WeeklyCalendar timeSlots={data.timeSlots} days={data.days} />
    </div>
  );
}

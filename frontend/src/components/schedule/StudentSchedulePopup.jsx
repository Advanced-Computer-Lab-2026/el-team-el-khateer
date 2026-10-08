import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import Modal from './Modal';
import ScheduleView from './ScheduleView';
import ViewScheduleConfirmation from './ViewScheduleConfirmation';
import { RED } from './styles';

// Owner: M9 - staff (advisor / coordinator / administrator) opening a student's schedule.
// Asks "View schedule?" first; on View, shows the schedule (with its status for advising students).
// Usage in a student list:
//   const [selected, setSelected] = useState(null);
//   <button onClick={() => setSelected(student)}>{student.fullName}</button>
//   <StudentSchedulePopup student={selected} onClose={() => setSelected(null)} />
export default function StudentSchedulePopup({ student, onClose }) {
  const [confirmed, setConfirmed] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  // Start from the "View schedule?" step whenever a different student is picked
  useEffect(() => {
    setConfirmed(false);
    setData(null);
    setError('');
  }, [student]);

  useEffect(() => {
    if (!confirmed || !student) return;
    let cancelled = false;
    api
      .get(`/schedule/students/${encodeURIComponent(student.studentId)}`)
      .then((res) => !cancelled && setData(res))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [confirmed, student]);

  if (!student) return null;

  if (!confirmed) {
    return <ViewScheduleConfirmation name={student.fullName} onCancel={onClose} onView={() => setConfirmed(true)} />;
  }

  return (
    <Modal title={`${student.fullName}'s schedule`} onClose={onClose} width={1100}>
      {error && <p role="alert" style={{ color: RED }}>{error}</p>}
      {!error && !data && <p>Loading schedule...</p>}
      {data && <ScheduleView data={data} />}
    </Modal>
  );
}

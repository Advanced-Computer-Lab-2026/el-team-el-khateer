import Modal from './Modal';

// Owner: M9. "View schedule?" popup with Cancel / View, shown before opening a student's or group's schedule.
// `name` (optional) says whose schedule, e.g. "Omar Hassan" or "Group 1-B".
export default function ViewScheduleConfirmation({ name, onCancel, onView }) {
  return (
    <Modal
      title="View schedule?"
      onClose={onCancel}
      footer={
        <>
          <button onClick={onCancel}>Cancel</button>
          <button onClick={onView} autoFocus>View</button>
        </>
      }
    >
      {name && <p style={{ margin: 0 }}>Open the schedule of <strong>{name}</strong>.</p>}
    </Modal>
  );
}

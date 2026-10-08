import Modal from './Modal';
import { cell, table, MUTED } from './styles';

// Owner: M9. Popup with a registered course's name, code, credit hours and its sections.
// Only the Lecture / Lab / Tutorial sections the course actually has are shown (the API leaves out the rest).
export default function CourseDetailsPopup({ course, onClose }) {
  return (
    <Modal title={`${course.code} - ${course.name}`} onClose={onClose} width={560}>
      <p style={{ margin: '0 0 16px', color: MUTED }}>
        <strong>Credit hours:</strong> {course.creditHours}
      </p>

      {course.sections.length === 0 && <p>No class times have been scheduled for this course.</p>}

      {course.sections.map((section) => (
        <div key={section.type} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{section.label}</div>
          <table style={table}>
            <thead>
              <tr>
                <th style={cell}>Day</th>
                <th style={cell}>Time</th>
                <th style={cell}>Location</th>
              </tr>
            </thead>
            <tbody>
              {section.slots.map((slot, i) => (
                <tr key={i}>
                  <td style={cell}>{slot.day}</td>
                  <td style={cell}>{slot.startTime} - {slot.endTime}</td>
                  <td style={cell}>{slot.location || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </Modal>
  );
}

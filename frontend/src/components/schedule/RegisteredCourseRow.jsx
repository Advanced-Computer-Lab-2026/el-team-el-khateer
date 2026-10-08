import { cell } from './styles';

// Owner: M9. One registered course as a table row: code, name, credit hours. The whole row is clickable.
export default function RegisteredCourseRow({ course, onSelect }) {
  return (
    <tr
      onClick={() => onSelect(course)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(course);
        }
      }}
      tabIndex={0}
      title="Show lecture, lab and tutorial times"
      style={{ cursor: 'pointer' }}
    >
      <td style={cell}><strong>{course.code}</strong></td>
      <td style={cell}>{course.name}</td>
      <td style={{ ...cell, textAlign: 'right' }}>{course.creditHours}</td>
    </tr>
  );
}

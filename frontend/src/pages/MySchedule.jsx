import { Link } from 'react-router-dom';
import Section from '../components/Section';
import Schedule from './Schedule';
import RegisteredCourses from './RegisteredCourses';

// One page for "My schedule" and "Registered courses". Calendar sync is a button here, not a separate menu entry.
export default function MySchedule() {
  return (
    <div className="sections">
      <Section
        title="My schedule"
        actions={
          <Link className="btn" to="/calendar-sync">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 0 0-15-6.7L3 8" /><path d="M3 3v5h5" /><path d="M3 12a9 9 0 0 0 15 6.7l3-2.7" /><path d="M16 16h5v5" /></svg>
            Calendar sync
          </Link>
        }
      >
        <Schedule />
      </Section>
      <Section title="Registered courses"><RegisteredCourses /></Section>
    </div>
  );
}

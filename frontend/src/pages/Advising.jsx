import Section from '../components/Section';
import MyMeetings from './MyMeetings';

// Meetings with the student's advisor. Scheduling preferences live under Schedule, slot-change, extra-hours and
// exit-exam requests under Requests, and the advisor's contact card on the Profile page.
export default function Advising() {
  return (
    <div className="sections">
      <Section title="Meetings with your advisor"><MyMeetings /></Section>
    </div>
  );
}

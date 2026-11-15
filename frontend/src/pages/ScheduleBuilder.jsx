import { useState } from 'react';
import { useParams } from 'react-router-dom';
import CreateDraftForm from '../components/builder/CreateDraftForm';
import SlotList from '../components/builder/SlotList';
import DraftCourseList from '../components/builder/DraftCourseList';
import MandatoryCourses from '../components/builder/MandatoryCourses';
import RemovalRequestForm from '../components/builder/RemovalRequestForm';
import EligibleCourses from '../components/builder/EligibleCourses';
import ValidationPanel from '../components/builder/ValidationPanel';
import ScheduleActions from '../components/builder/ScheduleActions';
import SlotEditor from '../components/builder/SlotEditor';
import CreditHoursSummary from '../components/builder/CreditHoursSummary';
import BachelorProject from '../components/builder/BachelorProject';

// Owner: M8 | Shell of the schedule builder, opened at /schedule-builder/:studentId.
// Everyone else writes components/builder/<Name>.jsx and adds ONE line in their slot below.
export default function ScheduleBuilder() {
  const { studentId } = useParams();
  const [session, setSession] = useState(null); // { student, term, schedule }

  return (
    <div>
      <h1>Schedule builder</h1>

      <CreateDraftForm studentId={studentId} onLoaded={setSession} />

      {session && session.schedule && (
        <div>
  {/* SLOT: M10 mandatory courses     (feature/mandatory-courses-select) */}
<MandatoryCourses session={session} onChange={setSession} />

{/* SLOT: M10 removal requests      (feature/mandatory-removal-request) */}
<RemovalRequestForm session={session} />
          {/* SLOT: M5 draft course list      (feature/draft-save-continue) */}
          <DraftCourseList session={session} onChange={setSession} />     
          {/* SLOT: M6 eligible courses       (feature/eligible-courses) */}
          <EligibleCourses session={session} onChange={setSession} />
          {/* SLOT: M7 slot list              (feature/slot-view) */}
          <SlotList session={session} onChange={setSession} />
          {/* SLOT: M6 slot editor            (feature/slot-change) */}
          <SlotEditor session={session} onChange={setSession} />
          {/* SLOT: M6 validation panel       (feature/schedule-validation) */}
          <ValidationPanel session={session} />
          {/* SLOT: M4 credit hours summary   (feature/credit-hours-summary) */}
          <CreditHoursSummary session={session} />
          {/* SLOT: M4 bachelor project       (feature/bachelor-project) */}
          <BachelorProject session={session} onChange={setSession} />
          {/* SLOT: M1 schedule actions       (feature/schedule-ready) */}
          <ScheduleActions session={session} onChange={setSession} />
        </div>
      )}
    </div>
  );
}

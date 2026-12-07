import Section from '../components/Section';
import RequestSlotChange from './RequestSlotChange';
import MySlotChanges from './MySlotChanges';

// An advising student sends a slot-change request and follows the ones already sent, on one page.
export default function SlotChanges() {
  return (
    <div className="sections">
      <Section title="Request a slot change"><RequestSlotChange /></Section>
      <Section title="My slot-change requests"><MySlotChanges /></Section>
    </div>
  );
}

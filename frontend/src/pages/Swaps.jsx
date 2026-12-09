import Section from '../components/Section';
import SwapGroups from './SwapGroups';
import OpenSwaps from './OpenSwaps';
import ChainSwaps from './ChainSwaps';
import MySwaps from './MySwaps';

// Swapping groups, the open swap offers and my own swaps on one page.
export default function Swaps() {
  return (
    <div className="sections">
      <Section title="Swap groups"><SwapGroups /></Section>
      <Section title="Open swaps"><OpenSwaps /></Section>
      <Section title="Chain swaps"><ChainSwaps /></Section>
      <Section title="My swaps"><MySwaps /></Section>
    </div>
  );
}

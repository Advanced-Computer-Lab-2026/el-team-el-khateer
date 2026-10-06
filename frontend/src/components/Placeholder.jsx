// Shown by every page stub until its owner builds it.
export default function Placeholder({ title, owner, reqs }) {
  return (
    <div>
      <h2>{title}</h2>
      <p>TODO - {owner} (requirements {reqs})</p>
    </div>
  );
}

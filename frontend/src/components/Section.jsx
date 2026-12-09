// A titled block of a merged page (see nav/navItems.js). The embedded page keeps its own logic; its own
// <h1> is hidden by CSS because the section head already carries the title.
export default function Section({ title, count, actions, children, id }) {
  return (
    <section className="section" id={id} aria-label={title}>
      <div className="section-head">
        <h2>{title}{count != null && <span className="chip-stat" style={{ marginLeft: 8 }}>{count}</span>}</h2>
        {actions}
      </div>
      <div className="section-body">{children}</div>
    </section>
  );
}

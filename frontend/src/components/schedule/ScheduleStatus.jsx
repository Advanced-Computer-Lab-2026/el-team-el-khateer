// Owner: M9. Schedule status badge (advising students only), same look as the Offerings status badge.
const COLORS = {
  processed: { background: '#d1fadf', color: '#067647' },
  ready_for_review: { background: '#e8dcc0', color: '#6a1a30' },
  draft: { background: 'var(--chip)', color: 'var(--ink-2)' },
};

const LABELS = {
  processed: 'Processed',
  ready_for_review: 'Ready for Student Review',
  draft: 'Draft',
};

export default function ScheduleStatus({ status, label }) {
  if (!status) return null;
  return (
    <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, ...(COLORS[status] || COLORS.draft) }}>
      {label || LABELS[status] || status}
    </span>
  );
}

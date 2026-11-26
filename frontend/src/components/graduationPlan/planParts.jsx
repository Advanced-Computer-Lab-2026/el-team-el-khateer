// Owner: M10 - graduation plans (reqs 103-114). Labels and the read-only term view shared by the plan pages.

export const STATUS_LABELS = {
  draft: 'Private draft',
  rejected: 'Returned by Coordinator (private draft)',
  submitted: 'Awaiting Coordinator decision',
  accepted: 'Accepted',
};
export const STATUS_COLORS = { draft: 'var(--ink-2)', rejected: 'crimson', submitted: '#b26a00', accepted: 'green' };

export const formatDate = (value) => (value ? new Date(value).toLocaleString() : '-');

export function StatusBadge({ status }) {
  return (
    <span style={{ color: STATUS_COLORS[status] || 'inherit', fontWeight: 600 }}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

const cell = { textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid var(--border)', verticalAlign: 'top' };

// The plan's terms: one block per term with its courses and hour total. `limits` (optional) is the
// validation.termHours list from the server, shown as "hours / limit".
export function PlanTerms({ terms, limits }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
      {terms.map((t) => {
        const limit = limits && limits.find((l) => l.label === t.label);
        const over = limit && t.totalHours > limit.limit;
        return (
          <div key={t.label} style={{ flex: '1 1 280px', border: '1px solid var(--border-strong)', borderRadius: 6, padding: 12 }}>
            <h3 style={{ marginTop: 0 }}>{t.label}</h3>
            {t.courses.length === 0 ? (
              <p><small>No courses.</small></p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  {t.courses.map((c) => (
                    <tr key={String(c.course)}>
                      <td style={cell}>{c.code}</td>
                      <td style={cell}>{c.name}</td>
                      <td style={cell}>{c.creditHours} CH</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p style={{ marginBottom: 0, color: over ? 'crimson' : 'inherit', fontWeight: 600 }}>
              {t.totalHours} credit hours{limit ? ` (limit ${limit.limit})` : ''}
            </p>
          </div>
        );
      })}
    </div>
  );
}

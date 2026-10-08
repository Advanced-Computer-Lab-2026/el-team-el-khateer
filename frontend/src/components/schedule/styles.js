// Owner: M9. Shared inline styles for the schedule components, using the same values as the
// rest of the app (Offerings, AdvisorAssignments, Notifications).
export const BORDER = '#e4e7eb';
export const MUTED = '#616e7c';
export const RED = '#b42318';

export const box = { background: '#fff', padding: 20, borderRadius: 6 };
export const cell = { textAlign: 'left', padding: '8px 12px', borderBottom: `1px solid ${BORDER}` };
export const table = { borderCollapse: 'collapse', width: '100%', background: '#fff' };

// A button that looks like a link (used for clickable names)
export const linkButton = {
  padding: 0,
  border: 'none',
  background: 'none',
  color: '#0a5dc2',
  font: 'inherit',
  textAlign: 'left',
  textDecoration: 'underline',
  cursor: 'pointer',
};

export const typeName = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '');

// Owner: M9. "View schedule" button shown next to a student's name in the staff student lists.
// Stops the click from reaching the row, which opens the student's details page.
export function ViewScheduleButton({ onClick, name }) {
  return (
    <button
      type="button"
      className="btn-sm"
      title="View schedule"
      aria-label={name ? `View schedule of ${name}` : 'View schedule'}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      Schedule
    </button>
  );
}

// Returns `columns` with the Full Name column showing the name and a "View schedule" button
export function withViewScheduleButton(columns, onView) {
  return columns.map((c) =>
    c.key === 'fullName'
      ? {
          ...c,
          render: (s) => (
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>{s.fullName}</span>
              <ViewScheduleButton onClick={() => onView(s)} name={s.fullName} />
            </span>
          ),
        }
      : c
  );
}

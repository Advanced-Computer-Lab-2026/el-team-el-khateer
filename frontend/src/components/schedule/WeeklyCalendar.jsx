import { BORDER, MUTED, typeName } from './styles';

// Owner: M9. Weekly calendar: 6 days (Saturday-Thursday) x 5 fixed time slots.
// Each slot shows its lecture / tutorial / lab, or stays empty (a gap). Days with no classes are "Day off".
// Props come straight from the schedule endpoints:
//   timeSlots: [{ slot, startTime, endTime }]   days: [{ day, isDayOff, sessions }]

const td = { border: `1px solid ${BORDER}`, padding: 8, verticalAlign: 'top' };
const th = { ...td, background: 'var(--surface-2)', fontSize: 13, textAlign: 'center' };

function SessionCell({ session }) {
  return (
    <div style={{ fontSize: 13, lineHeight: 1.4 }}>
      <strong>{session.courseCode}</strong>
      {session.courseName && <div>{session.courseName}</div>}
      <div style={{ color: MUTED, fontSize: 12 }}>
        {typeName(session.type)}
        {session.location && ` · ${session.location}`}
      </div>
    </div>
  );
}

export default function WeeklyCalendar({ timeSlots = [], days = [] }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 720, tableLayout: 'fixed', background: 'var(--card)' }}>
        <thead>
          <tr>
            <th style={{ ...th, width: 110, textAlign: 'left' }}>Day</th>
            {timeSlots.map((t) => (
              <th key={t.slot} style={th}>
                Slot {t.slot}
                <div style={{ fontWeight: 400, color: MUTED }}>{t.startTime} – {t.endTime}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row" style={{ ...td, textAlign: 'left', verticalAlign: 'middle' }}>{d.day}</th>
              {d.isDayOff ? (
                <td
                  colSpan={timeSlots.length}
                  style={{ ...td, background: 'var(--surface-2)', color: MUTED, fontStyle: 'italic', textAlign: 'center', verticalAlign: 'middle' }}
                >
                  Day off
                </td>
              ) : (
                timeSlots.map((t) => {
                  const sessions = d.sessions.filter((s) => s.startTime === t.startTime);
                  return (
                    <td key={t.slot} style={{ ...td, height: 72 }}>
                      {sessions.map((s, i) => (
                        <SessionCell key={i} session={s} />
                      ))}
                    </td>
                  );
                })
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

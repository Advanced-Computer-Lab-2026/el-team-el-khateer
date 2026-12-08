import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Owner: M3 (Jolie) | Sprint 3 extra feature: Advisor Office Hours & Meetings
// A time box you can TYPE into or PICK from, like the time pickers of Google Calendar / Outlook:
//   - clicking it (or the arrow) opens the full list, centred on the current time
//   - typing keeps the full list and moves the highlight to the closest time
//   - ↑ ↓ move, Enter chooses (a fully typed time such as 9:40 is kept exactly), Esc closes
// The list is drawn in a PORTAL on <body> with fixed coordinates, so no panel with
// overflow: hidden (like .panel) can cut it off. Modal.jsx uses the same technique.

const LIST_HEIGHT = 240; // preferred height of the list
const MIN_HEIGHT = 120; // below this, open upwards instead
const GAP = 4; // space between the box and the list

const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmmOf = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Reads a time while it is still being typed: "9" -> 9:00, "9:4" -> 9:40, "93" -> 9:30, "2p" -> 14:00.
// Returns minutes since midnight, or null if it does not look like a time yet.
function partialMinutes(text) {
  let t = String(text || '').trim().toLowerCase().replace(/\s+/g, '');
  // Digits only, no separator: "930" / "0930" -> 9:30, and "93" -> 9:3(0) because 93 is not an hour
  const compact = t.match(/^(\d+)(a|am|p|pm)?$/);
  if (compact) {
    const d = compact[1];
    const suffix = compact[2] || '';
    if (d.length >= 3) t = `${d.slice(0, -2)}:${d.slice(-2)}${suffix}`;
    else if (d.length === 2 && Number(d) > 23) t = `${d[0]}:${d[1]}${suffix}`;
  }
  const m = t.match(/^(\d{1,2})(?:[:.](\d{0,2}))?(a|am|p|pm)?$/);
  if (!m) return null;
  let hours = Number(m[1]);
  const digits = m[2] || '';
  const minutes = digits.length === 1 ? Number(digits) * 10 : Number(digits || 0);
  if (m[3] && m[3].startsWith('p') && hours < 12) hours += 12;
  if (m[3] && m[3].startsWith('a') && hours === 12) hours = 0;
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

// Index of the option nearest to what was typed (ties go to the earlier time)
function closestIndex(text, options) {
  const target = partialMinutes(text);
  if (target === null || options.length === 0) return -1;
  let best = 0;
  options.forEach((o, i) => {
    if (Math.abs(minutesOf(o) - target) < Math.abs(minutesOf(options[best]) - target)) best = i;
  });
  return best;
}

// The exact time typed, if it is complete ("9:40" -> "09:40"), else null.
// Exported so the page tidies typed text with exactly the same rules.
export function typedTime(text) {
  const t = String(text || '').trim();
  if (!/^(\d{1,2}([:.]\d{2})?|\d{3,4})\s*(am|pm|a|p)?$/i.test(t)) return null;
  const m = partialMinutes(t);
  return m === null ? null : hhmmOf(m);
}

// describe (optional): a short muted detail shown next to each time in the list, e.g. "2 meetings · 1 h"
export default function TimeCombo({ id, value, options, onType, onPick, onCommit, invalid, describedBy, placeholder, describe }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // highlighted option
  const [navigated, setNavigated] = useState(false); // true = ↑/↓ used since the last key typed
  const [place, setPlace] = useState(null); // fixed position of the list on the screen
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const centreNext = useRef(false); // centre the highlighted time (after opening or typing)
  const listId = `${id}-list`;

  // Measure the box and decide where the list goes: under it, or above it when there is no room.
  const measure = useCallback(() => {
    const box = inputRef.current && inputRef.current.getBoundingClientRect();
    if (!box) return;
    const below = window.innerHeight - box.bottom - GAP - 8;
    const above = box.top - GAP - 8;
    const up = below < MIN_HEIGHT && above > below;
    setPlace({
      left: box.left,
      width: Math.max(box.width, 130),
      maxHeight: Math.max(Math.min(LIST_HEIGHT, up ? above : below), 80),
      ...(up ? { bottom: window.innerHeight - box.top + GAP } : { top: box.bottom + GAP }),
    });
  }, [describe]);

  // While open, follow the box when the page (or any scroll area) scrolls or the window resizes
  useLayoutEffect(() => {
    if (!open) return undefined;
    measure();
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [open, measure]);

  // Scroll ONLY the list (never the page) so the highlighted time is visible.
  useEffect(() => {
    const list = listRef.current;
    if (!open || active < 0 || !list) return;
    const item = list.children[active];
    if (!item) return;
    if (centreNext.current) {
      list.scrollTop = item.offsetTop - list.clientHeight / 2 + item.offsetHeight / 2;
      centreNext.current = false;
      return;
    }
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top - 4;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
  }, [open, active, place]);

  function openList() {
    centreNext.current = true;
    setNavigated(false);
    setOpen(true);
    const current = options.indexOf(value);
    const near = closestIndex(value, options);
    setActive(current >= 0 ? current : Math.max(near, 0));
  }

  function pick(option) {
    onPick(option);
    setOpen(false);
    setNavigated(false);
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) return openList();
      setNavigated(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => Math.min(Math.max(i + step, 0), options.length - 1));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault(); // choose the time instead of submitting the form
      // Typed a full time (e.g. 9:40)? Keep it exactly. Moved with ↑/↓? Take the highlighted one.
      const exact = typedTime(value);
      if (!navigated && exact) pick(exact);
      else if (options[active]) pick(options[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation(); // close only the list, not a surrounding pop-up
      setOpen(false);
    }
  }

  const list =
    open && place
      ? createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            onMouseDown={(e) => e.preventDefault()} // keep the focus in the box while using the list
            style={{
              position: 'fixed', zIndex: 1100, left: place.left, top: place.top, bottom: place.bottom,
              // With details ("3 meetings · 1 h 30 min") the list grows to its longest line, so nothing wraps
              ...(describe ? { width: 'max-content', minWidth: place.width } : { width: place.width }),
              maxHeight: place.maxHeight, margin: 0, padding: 4, overflowY: 'auto', overscrollBehavior: 'contain', listStyle: 'none',
              background: 'var(--card)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)', boxShadow: 'var(--shadow-md)',
            }}
          >
            {options.map((option, i) => (
              <li
                key={option}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={option === value}
                onClick={() => pick(option)}
                onMouseEnter={() => setActive(i)}
                style={{
                  padding: '6px 10px', borderRadius: 6, cursor: 'pointer', fontVariantNumeric: 'tabular-nums',
                  background: i === active ? 'var(--gold-soft)' : 'transparent',
                  fontWeight: option === value ? 700 : 400,
                  display: 'flex', justifyContent: 'space-between', gap: 16, whiteSpace: 'nowrap',
                }}
              >
                <span>{option}</span>
                {describe && <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 13 }}>{describe(option)}</span>}
              </li>
            ))}
          </ul>,
          document.body
        )
      : null;

  return (
    <div style={{ position: 'relative', width: 130 }}>
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onFocus={(e) => e.target.select()} // typing replaces the old time straight away
        onClick={(e) => {
          if (open) return;
          openList();
          e.target.select(); // Chrome clears the selection on mouse-up, so select again after the click
        }}
        onChange={(e) => {
          const text = e.target.value;
          onType(text);
          if (!open) setOpen(true);
          setNavigated(false);
          const near = closestIndex(text, options);
          if (near >= 0) {
            centreNext.current = true; // jump the list to the closest time
            setActive(near);
          }
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setOpen(false);
          onCommit();
        }}
        style={{ width: '100%', paddingRight: 32, fontVariantNumeric: 'tabular-nums' }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Show times"
        onMouseDown={(e) => e.preventDefault()} // keep the focus in the box
        onClick={() => {
          if (open) setOpen(false);
          else openList();
          inputRef.current.focus();
        }}
        style={{
          position: 'absolute', right: 1, top: 1, bottom: 1, width: 30, minHeight: 0, padding: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: 10,
          border: 0, background: 'transparent', borderRadius: 'var(--radius-sm)',
        }}
      >
        {/* Same chevron as the app's dropdowns (index.css, select:not([multiple])) */}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="#3b3a34" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {list}
    </div>
  );
}

// Owner: M2 | SchedulePal (Sprint 3 extra feature)
// Never trust the LLM. Everything it proposes goes through cleanProposal() before the student sees it.
// The output has EXACTLY the shape that PUT /api/preferences/me (req 57, M8) accepts, and follows the same
// rules that endpoint enforces, so a proposal the student accepts can always be saved:
//   - days are Saturday..Thursday (SchedulingPreference.DAYS), capitalised
//   - time ranges are { start, end } in HH:MM with start before end
//   - a day cannot be both preferred and avoided
//   - a desired day off cannot also be a preferred day
//   - priorityOrder lists each category once
// Pure functions: no database, no network, easy to unit-test.
const { DAYS, CATEGORIES } = require('../models/SchedulingPreference');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_RANGES = 5;
const MAX_GROUPS = 5;
const MAX_UNSUPPORTED = 10;

const LABELS = {
  desiredDaysOff: 'a day off',
  preferredDays: 'a preferred day',
  avoidedDays: 'an avoided day',
};

// Plain text only: no markup, single spaces, length capped.
const plain = (s, max) =>
  String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

const capitalise = (d) => {
  const s = String(d ?? '').trim().toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function cleanDays(value, unsupported) {
  const out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const day = capitalise(raw);
    if (day === 'Friday') {
      unsupported.push({ text: 'Friday', reason: 'There are no classes on Friday, so it was left out.' });
    } else if (DAYS.includes(day) && !out.includes(day)) {
      out.push(day);
    }
  }
  return out;
}

function cleanRanges(value, unsupported) {
  const out = [];
  for (const r of Array.isArray(value) ? value : []) {
    if (!r || typeof r !== 'object') continue;
    const start = String(r.start ?? '');
    const end = String(r.end ?? '');
    // HH:MM strings compare correctly as text.
    if (!TIME.test(start) || !TIME.test(end) || start >= end) {
      unsupported.push({ text: plain(`${start} to ${end}`, 40), reason: 'This time range is not valid.' });
      continue;
    }
    if (!out.some((x) => x.start === start && x.end === end)) out.push({ start, end });
  }
  return out.slice(0, MAX_RANGES);
}

function cleanGroups(value) {
  const out = [];
  for (const g of Array.isArray(value) ? value : []) {
    const group = plain(g, 20);
    if (group && !out.includes(group)) out.push(group);
  }
  return out.slice(0, MAX_GROUPS);
}

// Every category exactly once, in the proposed order; anything missing goes to the end in the default order.
function cleanPriority(value) {
  const order = [];
  for (const c of Array.isArray(value) ? value : []) {
    if (CATEGORIES.includes(c) && !order.includes(c)) order.push(c);
  }
  CATEGORIES.forEach((c) => {
    if (!order.includes(c)) order.push(c);
  });
  return order;
}

// When the same day is in two categories that cannot overlap, the category the student ranked higher keeps it.
function resolveDayConflict(prefs, a, b, unsupported) {
  const [winner, loser] =
    prefs.priorityOrder.indexOf(a) <= prefs.priorityOrder.indexOf(b) ? [a, b] : [b, a];
  const clash = prefs[loser].filter((d) => prefs[winner].includes(d));
  if (!clash.length) return;
  prefs[loser] = prefs[loser].filter((d) => !clash.includes(d));
  clash.forEach((d) =>
    unsupported.push({
      text: d,
      reason: `${d} can't be both ${LABELS[winner]} and ${LABELS[loser]}; kept it as ${LABELS[winner]} (higher priority).`,
    })
  );
}

const isEmpty = (p) =>
  !p.preferredDays.length &&
  !p.avoidedDays.length &&
  !p.desiredDaysOff.length &&
  !p.preferredTimeRanges.length &&
  !p.avoidedTimeRanges.length &&
  !p.preferredGroups.length &&
  !p.note;

// raw: the object the LLM returned. Returns { proposed, unsupported, empty }.
function cleanProposal(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const unsupported = [];

  // What the model itself said it could not apply (academic-rule requests, non-preferences, ...).
  for (const u of Array.isArray(data.unsupported) ? data.unsupported : []) {
    if (!u || typeof u !== 'object') continue;
    const text = plain(u.text, 150);
    if (!text) continue;
    unsupported.push({ text, reason: plain(u.reason, 200) || 'This is not a scheduling preference.' });
  }

  const proposed = {
    preferredDays: cleanDays(data.preferredDays, unsupported),
    avoidedDays: cleanDays(data.avoidedDays, unsupported),
    desiredDaysOff: cleanDays(data.desiredDaysOff, unsupported),
    preferredTimeRanges: cleanRanges(data.preferredTimeRanges, unsupported),
    avoidedTimeRanges: cleanRanges(data.avoidedTimeRanges, unsupported),
    preferredGroups: cleanGroups(data.preferredGroups),
    note: plain(data.note, 500),
    priorityOrder: cleanPriority(data.priorityOrder),
  };

  // The same two rules as saveMyPreferences (preference.controller.js).
  resolveDayConflict(proposed, 'preferredDays', 'avoidedDays', unsupported);
  resolveDayConflict(proposed, 'desiredDaysOff', 'preferredDays', unsupported);

  // Several "Friday" notes from different lists say the same thing once.
  const seen = new Set();
  const uniqueUnsupported = unsupported.filter((u) => {
    const key = `${u.text}|${u.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    proposed,
    unsupported: uniqueUnsupported.slice(0, MAX_UNSUPPORTED),
    empty: isEmpty(proposed),
  };
}

module.exports = { cleanProposal };

const SchedulingPreference = require('../models/SchedulingPreference');
const { HttpError } = require('../middleware/errorHandler');

const { DAYS, CATEGORIES } = SchedulingPreference;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Optional advising deadline, e.g. ADVISING_DEADLINE=2026-11-15T23:59:00 in .env.
// If it is not set, there is no deadline check.
function getDeadline() {
  return process.env.ADVISING_DEADLINE ? new Date(process.env.ADVISING_DEADLINE) : null;
}

function cleanDays(value, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((d) => !DAYS.includes(d))) {
    throw new HttpError(400, `${field} must be a list of valid days`);
  }
  return [...new Set(value)];
}

function cleanRanges(value, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new HttpError(400, `${field} must be a list`);
  return value.map((r) => {
    if (!r || !TIME.test(r.start) || !TIME.test(r.end) || r.start >= r.end) {
      throw new HttpError(400, `${field}: each range needs a start and an end (HH:MM), start before end`);
    }
    return { start: r.start, end: r.end };
  });
}

function cleanPriority(value) {
  if (value === undefined) return CATEGORIES;
  if (
    !Array.isArray(value) ||
    value.some((c) => !CATEGORIES.includes(c)) ||
    new Set(value).size !== value.length
  ) {
    throw new HttpError(400, 'priorityOrder must list each preference type at most once');
  }
  return value;
}

// GET /api/preferences/me
exports.getMyPreferences = async (req, res, next) => {
  try {
    const preferences = await SchedulingPreference.findOne({ student: req.user._id });
    res.json({ preferences: preferences || null, deadline: getDeadline() });
  } catch (err) {
    next(err);
  }
};

// PUT /api/preferences/me  (submit the first time, update afterwards)
exports.saveMyPreferences = async (req, res, next) => {
  try {
    const deadline = getDeadline();
    if (deadline && new Date() > deadline) {
      throw new HttpError(403, 'The advising deadline has passed');
    }

    const body = req.body || {};
    const preferredDays = cleanDays(body.preferredDays, 'preferredDays');
    const avoidedDays = cleanDays(body.avoidedDays, 'avoidedDays');
    const desiredDaysOff = cleanDays(body.desiredDaysOff, 'desiredDaysOff');

    if (preferredDays.some((d) => avoidedDays.includes(d))) {
      throw new HttpError(400, 'A day cannot be both preferred and avoided');
    }
    if (desiredDaysOff.some((d) => preferredDays.includes(d))) {
      throw new HttpError(400, 'A desired day off cannot also be a preferred day');
    }

    const data = {
      preferredDays,
      avoidedDays,
      desiredDaysOff,
      preferredTimeRanges: cleanRanges(body.preferredTimeRanges, 'preferredTimeRanges'),
      avoidedTimeRanges: cleanRanges(body.avoidedTimeRanges, 'avoidedTimeRanges'),
      preferredGroups: Array.isArray(body.preferredGroups)
        ? body.preferredGroups.map((g) => String(g).trim()).filter(Boolean)
        : [],
      note: typeof body.note === 'string' ? body.note : '',
      priorityOrder: cleanPriority(body.priorityOrder),
    };

    const preferences = await SchedulingPreference.findOneAndUpdate(
      { student: req.user._id },
      data,
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    res.json({ preferences });
  } catch (err) {
    next(err);
  }
};
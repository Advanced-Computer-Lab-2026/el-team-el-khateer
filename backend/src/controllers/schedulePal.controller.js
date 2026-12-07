// Owner: M2 | SchedulePal (Sprint 3 extra feature)
// POST /api/schedulepal/parse   body { text }
//   -> { proposed, unsupported, empty, originalText }
// proposed has exactly the shape PUT /api/preferences/me accepts. NOTHING is saved here.
// The route already checked: logged in, advising student, advising deadline not passed.
const { HttpError } = require('../middleware/errorHandler');
const { parsePreferences } = require('../services/preferenceParser');
const { takeSlot } = require('../services/schedulePalRateLimit');

const MAX_TEXT = 500;

exports.parse = async (req, res, next) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text) throw new HttpError(400, 'Please describe your preferences first.');
    if (text.length > MAX_TEXT) throw new HttpError(400, `Please keep it under ${MAX_TEXT} characters.`);

    if (!takeSlot(req.user._id)) {
      throw new HttpError(429, 'You have used SchedulePal many times this hour. Please try again later or use the form below.');
    }

    const { proposed, unsupported, empty } = await parsePreferences(text);
    res.json({ proposed, unsupported, empty, originalText: text });
  } catch (err) {
    next(err);
  }
};

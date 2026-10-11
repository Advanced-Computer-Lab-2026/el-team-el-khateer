// Owner: M6 - requirements 16 (create an academic term) and 17 (update it).
const Term = require('../models/Term');
const { HttpError } = require('../middleware/errorHandler');
const { getCurrentTerm } = require('../services/termService');
const { isDeadlinePassed } = require('../services/termDeadlines');

const FIELDS = [
  'academicYear', 'season', 'termStart', 'termEnd',
  'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline',
];

// Only copy the fields we know about, so extra body keys are ignored.
function pickFields(body) {
  const data = {};
  FIELDS.forEach((f) => {
    if (body[f] !== undefined) data[f] = body[f];
  });
  return data;
}

async function assertNotDuplicate(academicYear, season, ignoreId) {
  const existing = await Term.findOne({ academicYear, season });
  if (existing && String(existing._id) !== String(ignoreId)) {
    throw new HttpError(409, `${season} ${academicYear} already exists`);
  }
}

// GET /api/terms   (any logged-in user) - newest term first
exports.listTerms = async (req, res, next) => {
  try {
    const terms = await Term.find().sort({ termStart: -1 });
    res.json(terms);
  } catch (err) {
    next(err);
  }
};

// GET /api/terms/current   (any logged-in user)
// The current term plus whether each deadline has passed, so pages can hide blocked actions.
exports.getCurrent = async (req, res, next) => {
  try {
    const term = await getCurrentTerm();
    if (!term) throw new HttpError(404, 'There is no current academic term');
    res.json({
      ...term.toJSON(),
      advisingDeadlinePassed: isDeadlinePassed(term, 'advising'),
      swapDeadlinePassed: isDeadlinePassed(term, 'swap'),
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/terms/:id   (any logged-in user)
exports.getTerm = async (req, res, next) => {
  try {
    const term = await Term.findById(req.params.id);
    if (!term) throw new HttpError(404, 'Academic term not found');
    res.json(term);
  } catch (err) {
    next(err);
  }
};

// POST /api/terms   (administrator only)
exports.createTerm = async (req, res, next) => {
  try {
    const term = new Term(pickFields(req.body));
    await term.validate();
    await assertNotDuplicate(term.academicYear, term.season);
    await term.save();
    res.status(201).json(term);
  } catch (err) {
    next(err);
  }
};

// PUT /api/terms/:id   (administrator only)
exports.updateTerm = async (req, res, next) => {
  try {
    const term = await Term.findById(req.params.id);
    if (!term) throw new HttpError(404, 'Academic term not found');

    // set + save (not findByIdAndUpdate) so the date checks in the model run on the full term.
    term.set(pickFields(req.body));
    await term.validate();
    await assertNotDuplicate(term.academicYear, term.season, term._id);
    await term.save();
    res.json(term);
  } catch (err) {
    next(err);
  }
};

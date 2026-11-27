
const { parseReviewQuery } = require('../services/slotChangeReviewQuery');
const { getScope, findRequests } = require('../services/slotChangeReview.adapter');

// GET /api/slot-change-review
// Requirements 43, 44, 45
exports.listRequests = async (req, res, next) => {
  try {
    const filters = parseReviewQuery(req.query);
    const scope = await getScope(req.user);
    const result = await findRequests({ scope, filters });

    res.json(result);
  } catch (err) {
    next(err);
  }
};

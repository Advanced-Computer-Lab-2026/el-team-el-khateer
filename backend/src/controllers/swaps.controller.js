// Owner: M9 | Req 35: create a swap request
const SwapRequest = require("../models/SwapRequest");
const Term = require("../models/Term");
const eventBus = require("../services/eventBus");
const { assertBeforeDeadline } = require("../services/termDeadlines");
const { HttpError } = require("../middleware/errorHandler");
const { getOwnSchedule, getSwappableGroups, courseKey } = require("./schedule.controller");

// The Term document for a schedule's term name, e.g. "Winter 2026-2027"
function findTermByName(name) {
  const [season, academicYear] = String(name).split(" ");
  return Term.findOne({ season, academicYear });
}

// Open requests whose swap deadline has passed become Expired.
async function expireStale() {
  const now = new Date();
  const passed = await Term.find({ swapDeadline: { $lt: now } }).lean();
  if (!passed.length) return;
  const names = passed.map((t) => `${t.season} ${t.academicYear}`);
  await SwapRequest.updateMany(
    { status: "Open", term: { $in: names } },
    { $set: { status: "Expired", expiredAt: now } }
  );
}

// POST /api/swaps   body: { desiredGroups: [groupId, ...] }
async function createSwapRequest(req, res, next) {
  try {
    const { schedule } = await getOwnSchedule(req.user);
    if (schedule.status !== "processed") throw new HttpError(400, "Your schedule must be processed first");

    const termDoc = await findTermByName(schedule.term);
    if (!termDoc) throw new HttpError(404, "Academic term not found");
    await assertBeforeDeadline(termDoc._id, "swap");

    const { desiredGroups } = req.body || {};
    if (!Array.isArray(desiredGroups) || desiredGroups.length === 0) {
      throw new HttpError(400, "Select at least one desired group");
    }
    const unique = [...new Set(desiredGroups.map(String))];

    const { groups } = await getSwappableGroups(req.user);
    const eligibleIds = new Set(groups.map((g) => String(g.groupId)));
    if (unique.some((id) => !eligibleIds.has(id))) {
      throw new HttpError(400, "One or more selected groups are not eligible for a swap");
    }

    await expireStale();
    try {
      const swap = await SwapRequest.create({
        requester: req.user._id,
        term: schedule.term,
        currentGroup: schedule.group._id || schedule.group,
        courseKey: courseKey(schedule),
        desiredGroups: unique,
      });
      eventBus.emit("swap.opened", { swapId: String(swap._id), requesterId: String(req.user._id) });
      res.status(201).json(swap);
    } catch (err) {
      if (err.code === 11000) throw new HttpError(409, "You already have an active swap request");
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

module.exports = { createSwapRequest, expireStale };
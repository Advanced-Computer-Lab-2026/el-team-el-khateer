// Owner: M9 | Reqs 35, 38, 39 (more added in later branches)
const mongoose = require("mongoose");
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

// ---------- Req 35: create a request ----------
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

// ---------- Req 38: my requests ----------
// GET /api/swaps/me   (normal student)
async function viewMySwaps(req, res, next) {
  try {
    await expireStale();
    const swaps = await SwapRequest.find({ requester: req.user._id })
      .populate("currentGroup", "studyGroup")
      .populate("desiredGroups", "studyGroup")
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      requests: swaps.map((s) => ({
        swapId: s._id,
        term: s.term,
        currentGroup: s.currentGroup ? s.currentGroup.studyGroup : null,
        desiredGroups: (s.desiredGroups || []).map((g) => g.studyGroup),
        status: s.status,
        createdAt: s.createdAt,
        completedAt: s.completedAt || null,
        withdrawnAt: s.withdrawnAt || null,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// ---------- Req 39: withdraw ----------
// PATCH /api/swaps/:id/withdraw   (owner, only while Open)
async function withdrawSwap(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, "Invalid swap id");
    await expireStale();

    // One atomic update: it only matches if the request is mine AND still Open.
    const swap = await SwapRequest.findOneAndUpdate(
      { _id: req.params.id, requester: req.user._id, status: "Open" },
      { $set: { status: "Withdrawn", withdrawnAt: new Date() } },
      { new: true }
    );
    if (!swap) {
      const exists = await SwapRequest.findOne({ _id: req.params.id, requester: req.user._id }).lean();
      if (!exists) throw new HttpError(404, "Swap request not found");
      throw new HttpError(409, `A ${exists.status.toLowerCase()} request cannot be withdrawn`);
    }
    res.json(swap);
  } catch (err) {
    next(err);
  }
}

module.exports = { createSwapRequest, viewMySwaps, withdrawSwap, expireStale };
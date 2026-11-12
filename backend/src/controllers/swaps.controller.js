// Owner: M9 | Reqs 35, 36, 37, 38, 39
const mongoose = require("mongoose");
const SwapRequest = require("../models/SwapRequest");
const Term = require("../models/Term");
const User = require("../models/User");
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

// ---------- Req 36: view open swaps ----------
async function viewOpenSwaps(req, res, next) {
  try {
    await expireStale();
    const { schedule } = await getOwnSchedule(req.user);
    
    if (schedule.status !== "processed") {
      throw new HttpError(400, "Your schedule must be processed first");
    }

    const openSwaps = await SwapRequest.find({
      status: "Open",
      term: schedule.term,
      requester: { $ne: req.user._id }
    })
      .populate("currentGroup", "studyGroup")
      .populate("desiredGroups", "studyGroup")
      .lean();

    const myCourseKey = courseKey(schedule);
    const myGroupId = String(schedule.group._id || schedule.group);

    const eligible = openSwaps.filter((swap) => {
      const myGroupIsDesired = (swap.desiredGroups || []).some(
        (g) => String(g._id) === myGroupId
      );
      if (!myGroupIsDesired) return false;
      if (swap.courseKey !== myCourseKey) return false;
      return true;
    });

    res.json({
      requests: eligible.map((s) => ({
        swapId: s._id,
        term: s.term,
        currentGroup: s.currentGroup ? s.currentGroup.studyGroup : null,
        desiredGroups: (s.desiredGroups || []).map((g) => g.studyGroup),
      })),
    });
  } catch (err) {
    next(err);
  }
}

// ---------- Req 37: complete a swap ----------
// ---------- Req 37: complete a swap ----------
async function completeSwap(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, "Invalid swap id");
    
    const swap = await SwapRequest.findById(req.params.id);
    if (!swap) throw new HttpError(404, "Swap request not found");
    
    // 1. Revalidate
    await expireStale();
    if (swap.status !== "Open") throw new HttpError(400, "This request is no longer open");
    if (String(swap.requester) === String(req.user._id)) throw new HttpError(400, "You cannot complete your own swap");
    
    const termDoc = await findTermByName(swap.term);
    if (!termDoc) throw new HttpError(404, "Academic term not found");
    await assertBeforeDeadline(termDoc._id, "swap");

    // 2. Fetch actual Mongoose documents for schedules
    const StudentSchedule = require("../models/StudentSchedule"); // Import at top ideally
    
    const mySchedule = await StudentSchedule.findOne({ student: req.user._id });
    const requesterSchedule = await StudentSchedule.findOne({ student: swap.requester });

    if (!mySchedule || !requesterSchedule) {
      throw new HttpError(400, "Both students must have schedules");
    }
    if (mySchedule.status !== "processed" || requesterSchedule.status !== "processed") {
      throw new HttpError(400, "Both schedules must be processed");
    }

    // 3. Revalidate: Group Membership and Course Match
    const myGroupId = String(mySchedule.group);
    const isMyGroupDesired = (swap.desiredGroups || []).some((g) => String(g) === myGroupId);
    if (!isMyGroupDesired) throw new HttpError(400, "Your group is not in the desired groups for this swap");

    if (swap.courseKey !== courseKey(mySchedule)) {
      throw new HttpError(400, "Your registered courses do not match the requester's");
    }

    // --- ATOMIC SWAP ---
    const originalRequesterGroup = requesterSchedule.group;
    const originalRequesterEntries = requesterSchedule.entries;
    
    const originalMyGroup = mySchedule.group;
    const originalMyEntries = mySchedule.entries;

    try {
      // Swap Requester to My Group
      requesterSchedule.group = originalMyGroup;
      requesterSchedule.entries = originalMyEntries;
      await requesterSchedule.save(); // Now this works!

      // Swap Me to Requester's Group
      mySchedule.group = originalRequesterGroup;
      mySchedule.entries = originalRequesterEntries;
      await mySchedule.save(); // And this works!

      // Update Swap Status
      swap.status = "Completed";
      swap.completedAt = new Date();
      await swap.save();

      eventBus.emit("swap.completed", { swapId: String(swap._id), requesterId: String(swap.requester), completerId: String(req.user._id) });

      res.json({ message: "Swap completed successfully", swap });

    } catch (error) {
      // ROLLBACK in case of failure
      requesterSchedule.group = originalRequesterGroup;
      requesterSchedule.entries = originalRequesterEntries;
      await requesterSchedule.save();

      mySchedule.group = originalMyGroup;
      mySchedule.entries = originalMyEntries;
      await mySchedule.save();

      throw new HttpError(500, "Failed to complete swap. Rolled back.");
    }
    
  } catch (err) {
    next(err);
  }
}
// ---------- Req 38: my requests ----------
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
async function withdrawSwap(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, "Invalid swap id");
    await expireStale();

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

module.exports = { 
  createSwapRequest, 
  viewOpenSwaps, 
  viewMySwaps, 
  withdrawSwap, 
  completeSwap, 
  expireStale 
};
// Owner: M9 | Reqs 35, 36, 37, 38, 39
const mongoose = require("mongoose");
const SwapRequest = require("../models/SwapRequest");
const StudentSchedule = require("../models/StudentSchedule");
const StandardGroup = require("../models/StandardGroup");
const Term = require("../models/Term");
const User = require("../models/User");
const eventBus = require("../services/eventBus");
const { assertBeforeDeadline } = require("../services/termDeadlines");
const { HttpError } = require("../middleware/errorHandler");
const CLAIM_TIMEOUT_MS = 60 * 1000;
const { getOwnSchedule, getSwappableGroups, courseKey, buildWeek } = require("./schedule.controller");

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
    { status: "Open", claimedBy: null, term: { $in: names } },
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
// A request is shown only when: my group is one of its desired groups, we have the exact same
// courses, and the requester's schedule is still processed, in the same term, and still in the
// group the request was made from. The requester's identity is never returned.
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
      requester: { $ne: req.user._id },
    })
      .populate("currentGroup", "studyGroup")
      .populate("desiredGroups", "studyGroup")
      .lean();

    const myCourseKey = courseKey(schedule);
    const myGroupId = String(schedule.group._id || schedule.group);

    const candidates = openSwaps.filter((swap) => {
      const myGroupIsDesired = (swap.desiredGroups || []).some((g) => String(g._id) === myGroupId);
      if (!myGroupIsDesired) return false;
      if (swap.courseKey !== myCourseKey) return false;
      return true;
    });

    // The requesters' current schedules (with course names) - used both to double-check
    // that each request is still valid and to show the timetable the viewer would receive.
    const requesterSchedules = await StudentSchedule.find({
      student: { $in: candidates.map((s) => s.requester) },
      term: schedule.term,
      status: "processed",
    })
      .populate("entries.course", "code name creditHours")
      .lean();
    const scheduleOf = new Map(requesterSchedules.map((s) => [String(s.student), s]));

    const requests = [];
    for (const swap of candidates) {
      const rs = scheduleOf.get(String(swap.requester));
      if (!rs) continue; // requester has no processed schedule for this term any more
      if (!swap.currentGroup || String(rs.group) !== String(swap.currentGroup._id)) continue; // moved group
      if (courseKey(rs) !== myCourseKey) continue; // registered courses changed

      requests.push({
        swapId: swap._id,
        term: swap.term,
        currentGroup: swap.currentGroup.studyGroup,
        desiredGroups: (swap.desiredGroups || []).map((g) => g.studyGroup),
        days: buildWeek(rs),
      });
    }

    res.json({ term: schedule.term, timeSlots: StudentSchedule.TIME_SLOTS, requests });
  } catch (err) {
    next(err);
  }
}

// ---------- Req 37: complete a swap ----------
async function completeSwap(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, "Invalid swap id");

    // 1. Revalidate: status, ownership, deadline
    await expireStale();
    const swap = await SwapRequest.findById(req.params.id);
    if (!swap) throw new HttpError(404, "Swap request not found");
    if (swap.status !== "Open") throw new HttpError(400, "This request is no longer open");
    if (String(swap.requester) === String(req.user._id)) throw new HttpError(400, "You cannot complete your own swap");

    const termDoc = await findTermByName(swap.term);
    if (!termDoc) throw new HttpError(404, "Academic term not found");
    await assertBeforeDeadline(termDoc._id, "swap");

    // 2. Both schedules, for the request's term
    const mySchedule = await StudentSchedule.findOne({ student: req.user._id, term: swap.term });
    const requesterSchedule = await StudentSchedule.findOne({ student: swap.requester, term: swap.term });

    if (!mySchedule || !requesterSchedule) {
      throw new HttpError(400, "Both students must have schedules for this term");
    }
    if (mySchedule.status !== "processed" || requesterSchedule.status !== "processed") {
      throw new HttpError(400, "Both schedules must be processed");
    }

    // 3. Revalidate: desired group, exact subject match, and that the request is still accurate
    const myGroupId = String(mySchedule.group);
    const isMyGroupDesired = (swap.desiredGroups || []).some((g) => String(g) === myGroupId);
    if (!isMyGroupDesired) throw new HttpError(400, "Your group is not in the desired groups for this swap");

    if (swap.courseKey !== courseKey(mySchedule)) {
      throw new HttpError(400, "Your registered courses do not match the requester's");
    }
    if (String(requesterSchedule.group) !== String(swap.currentGroup) || courseKey(requesterSchedule) !== swap.courseKey) {
      throw new HttpError(409, "This request is out of date and can no longer be completed");
    }

    // --- CLAIM, THEN EXCHANGE ---
    // Only the first completion can claim the request: the claim is one conditional update, so two
    // simultaneous completions cannot both pass. (The local MongoDB is a standalone server, which has no
    // transactions, so the exchange below is made safe with conditional updates and a compensating rollback.)
    const now = new Date();
    const staleClaim = new Date(now.getTime() - CLAIM_TIMEOUT_MS); // a claim that died mid-way is released
    const claimed = await SwapRequest.findOneAndUpdate(
      {
        _id: swap._id,
        status: "Open",
        $or: [{ claimedBy: null }, { claimedAt: { $lt: staleClaim } }],
      },
      { $set: { claimedBy: req.user._id, claimedAt: now } },
      { new: true }
    );
    if (!claimed) throw new HttpError(409, "This request was just completed or is no longer open");

    const releaseClaim = () =>
      SwapRequest.updateOne({ _id: swap._id, claimedBy: req.user._id }, { $set: { claimedBy: null }, $unset: { claimedAt: 1 } });

    // Plain-object snapshots, so nothing depends on documents that are about to change.
    const mine = { group: mySchedule.group, entries: mySchedule.toObject().entries };
    const theirs = { group: requesterSchedule.group, entries: requesterSchedule.toObject().entries };

    // Each schedule is only changed while it is still processed and still in the group we validated.
    const exchange = (schedule, from, to) =>
      StudentSchedule.updateOne(
        { _id: schedule._id, status: "processed", group: from.group },
        { $set: { group: to.group, entries: to.entries } }
      );

    let requesterMoved = false;
    try {
      const r1 = await exchange(requesterSchedule, theirs, mine); // requester moves into my group
      if (r1.matchedCount !== 1) throw new HttpError(409, "The requester's schedule changed. The swap was not applied.");
      requesterMoved = true;

      const r2 = await exchange(mySchedule, mine, theirs); // I move into the requester's group
      if (r2.matchedCount !== 1) throw new HttpError(409, "Your schedule changed. The swap was not applied.");

      // Close the request and record who completed it (only while this completion still holds the claim)
      const done = await SwapRequest.updateOne(
        { _id: swap._id, status: "Open", claimedBy: req.user._id },
        { $set: { status: "Completed", completedAt: new Date(), completedBy: req.user._id } }
      );
      if (done.matchedCount !== 1) throw new HttpError(409, "The request was closed while completing. The swap was not applied.");
    } catch (error) {
      // ROLLBACK: put the schedules back the way they were, then free the request for a later attempt
      if (requesterMoved) {
        try {
          await StudentSchedule.updateOne(
            { _id: requesterSchedule._id, group: mine.group },
            { $set: { group: theirs.group, entries: theirs.entries } }
          );
        } catch (rollbackError) {
          console.error("[swaps] rollback failed:", rollbackError);
        }
      }
      try {
        await releaseClaim();
      } catch (releaseError) {
        console.error("[swaps] could not release the claim:", releaseError);
      }
      if (error instanceof HttpError) throw error;
      console.error("[swaps] completeSwap failed, rolled back:", error);
      throw new HttpError(500, "Failed to complete swap. Rolled back.");
    }
    swap.status = "Completed";
    swap.completedBy = req.user._id;

    // --- AFTER THE SWAP (the swap itself is done; problems here are logged, not rolled back) ---

    // Keep User.studyGroup in step with the new groups (the coordinator's student view reads it)
    let requesterNewGroup = null;
    let completerNewGroup = null;
    try {
      const groups = await StandardGroup.find({ _id: { $in: [mine.group, theirs.group] } })
        .select("studyGroup")
        .lean();
      const nameOf = new Map(groups.map((g) => [String(g._id), g.studyGroup]));
      requesterNewGroup = nameOf.get(String(mine.group)) || null;
      completerNewGroup = nameOf.get(String(theirs.group)) || null;
      if (requesterNewGroup) await User.updateOne({ _id: swap.requester }, { studyGroup: requesterNewGroup });
      if (completerNewGroup) await User.updateOne({ _id: req.user._id }, { studyGroup: completerNewGroup });
    } catch (err) {
      console.error("[swaps] could not update User.studyGroup:", err);
    }

    // My own Open request (if any) is now meaningless - I changed group - so close it as Withdrawn
    try {
      await SwapRequest.updateMany(
        { requester: req.user._id, status: "Open", term: swap.term },
        { $set: { status: "Withdrawn", withdrawnAt: new Date() } }
      );
    } catch (err) {
      console.error("[swaps] could not close the completer's own open request:", err);
    }

    eventBus.emit("swap.completed", {
      swapId: String(swap._id),
      requesterId: String(swap.requester),
      completerId: String(req.user._id),
      requesterNewGroup,
      completerNewGroup,
    });

    res.json({ message: "Swap completed successfully", swap });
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
        chainSize: s.chainSize || null,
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
      { _id: req.params.id, requester: req.user._id, status: "Open", claimedBy: null },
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
  expireStale,
  findTermByName,
};

// Owner: M9 | Chain swaps ("double switching"), an extension of reqs 35-39.
//
// A direct swap needs two students who want each other's groups. A chain lets a loop of 3-4 students
// swap at once: A (G1) wants G3, B (G3) wants G2, C (G2) wants G1 -> A to G3, B to G2, C to G1.
//
//   - Every Open swap request is a node. There is an edge X -> Y when Y's current group is one of X's
//     desired groups; following the edge, X takes Y's place (Y's group and timetable).
//   - A chain is a cycle of 3-4 nodes through the viewer's own request, each group at most once.
//     Every group loses one student and gains one, so group sizes never change.
//   - Everyone is in the same term with exactly the same courses, has an Open request, and the swap
//     deadline has not passed. Participants stay anonymous: only group numbers and timetables are shown.
//   - Confirming revalidates everything, claims every request (the first valid execution wins), then
//     moves all schedules and closes all requests together, or changes nothing.
const mongoose = require("mongoose");
const SwapRequest = require("../models/SwapRequest");
const StudentSchedule = require("../models/StudentSchedule");
const StandardGroup = require("../models/StandardGroup");
const User = require("../models/User");
const eventBus = require("../services/eventBus");
const { assertBeforeDeadline } = require("../services/termDeadlines");
const { HttpError } = require("../middleware/errorHandler");
const { getOwnSchedule, courseKey, buildWeek } = require("./schedule.controller");
const { expireStale, findTermByName } = require("./swaps.controller");

const MIN_CHAIN = 3; // a loop of 2 is a direct swap (Open swaps)
const MAX_CHAIN = 4;
const MAX_CHAINS_SHOWN = 5;
const CLAIM_TIMEOUT_MS = 60 * 1000; // same as completeSwap: a claim that died mid-way is released

const unclaimed = (now) => ({
  $or: [{ claimedBy: null }, { claimedAt: { $lt: new Date(now.getTime() - CLAIM_TIMEOUT_MS) } }],
});

// The Open requests of a term + course set that are still accurate: the requester's schedule is
// processed, still in the group the request was made from, and still has the same courses.
async function loadNodes(term, key) {
  const requests = await SwapRequest.find({ status: "Open", term, courseKey: key, ...unclaimed(new Date()) })
    .sort({ createdAt: 1 }) // older requests are matched first
    .lean();
  const schedules = await StudentSchedule.find({
    student: { $in: requests.map((r) => r.requester) },
    term,
    status: "processed",
  })
    .populate("entries.course", "code name creditHours")
    .lean();
  const scheduleOf = new Map(schedules.map((s) => [String(s.student), s]));

  const nodes = [];
  for (const request of requests) {
    const schedule = scheduleOf.get(String(request.requester));
    if (!schedule || String(schedule.group) !== String(request.currentGroup) || courseKey(schedule) !== key) continue;
    nodes.push({
      id: String(request._id),
      request,
      schedule,
      group: String(request.currentGroup),
      wants: new Set((request.desiredGroups || []).map(String)),
    });
  }
  return nodes;
}

// Cycles of MIN_CHAIN..MAX_CHAIN nodes that start at `start`, shortest first. Chains that visit the same
// groups in the same order look identical to the viewer, so only the first (oldest requests) is kept.
function findChains(start, nodes) {
  const inGroup = new Map();
  for (const n of nodes) {
    if (!inGroup.has(n.group)) inGroup.set(n.group, []);
    inGroup.get(n.group).push(n);
  }

  const found = new Map();
  const path = [start];
  const groups = [start.group];
  const walk = () => {
    const last = path[path.length - 1];
    if (path.length >= MIN_CHAIN && last.wants.has(start.group)) {
      const key = groups.join(">");
      if (!found.has(key)) found.set(key, [...path]);
    }
    if (path.length === MAX_CHAIN) return;
    for (const group of last.wants) {
      if (groups.includes(group)) continue; // each group at most once (this also excludes `start`)
      for (const next of inGroup.get(group) || []) {
        path.push(next);
        groups.push(next.group);
        walk();
        path.pop();
        groups.pop();
      }
    }
  };
  walk();

  return [...found.values()].sort((a, b) => a.length - b.length).slice(0, MAX_CHAINS_SHOWN);
}

async function groupNames(ids) {
  const groups = await StandardGroup.find({ _id: { $in: ids } }).select("studyGroup").lean();
  return new Map(groups.map((g) => [String(g._id), g.studyGroup]));
}

// ---------- GET /api/swaps/chains: chains that include my Open request ----------
async function viewChainSwaps(req, res, next) {
  try {
    await expireStale();
    const { schedule } = await getOwnSchedule(req.user);
    if (schedule.status !== "processed") throw new HttpError(400, "Your schedule must be processed first");

    const result = { term: schedule.term, timeSlots: StudentSchedule.TIME_SLOTS, hasOpenRequest: false, chains: [] };
    const mine = await SwapRequest.findOne({ requester: req.user._id, status: "Open", term: schedule.term }).lean();
    if (!mine) return res.json(result);
    result.hasOpenRequest = true;

    const nodes = await loadNodes(schedule.term, courseKey(schedule));
    const start = nodes.find((n) => n.id === String(mine._id));
    if (!start) return res.json(result); // my request is out of date or being completed right now

    const chains = findChains(start, nodes);
    const nameOf = await groupNames([...new Set(chains.flat().map((n) => n.group))]);
    const name = (id) => nameOf.get(id) ?? null;

    result.chains = chains.map((path) => ({
      swapIds: path.map((n) => n.id), // the order matters: each request moves into the next one's group
      size: path.length,
      groups: path.map((n) => name(n.group)), // the loop, starting with my group
      newGroup: name(path[1].group),
      days: buildWeek(path[1].schedule), // the timetable I would receive
    }));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

// ---------- execution helpers ----------

// The server refuses transactions when it is not a replica set (e.g. the local standalone MongoDB).
const transactionsUnsupported = (err) =>
  err && (err.code === 20 || /Transaction numbers are only allowed|replica set member or mongos/i.test(err.message || ""));

// One pass over the chain: move every schedule, then close every request. `session` is set inside a
// transaction; `applied` records the moves already written, for the rollback when there is no transaction.
async function applyChain({ moves, ids, chainId, userId, session, applied }) {
  const opts = session ? { session } : {};
  for (const move of moves) {
    // Only while the schedule is still processed and still in the group we validated
    const r = await StudentSchedule.updateOne(
      { _id: move.scheduleId, status: "processed", group: move.from.group },
      { $set: { group: move.to.group, entries: move.to.entries } },
      opts
    );
    if (r.matchedCount !== 1) throw new HttpError(409, "A schedule in this chain changed. The chain swap was not applied.");
    if (applied) applied.push(move);
  }

  const closed = await SwapRequest.updateMany(
    { _id: { $in: ids }, status: "Open", claimedBy: userId },
    { $set: { status: "Completed", completedAt: new Date(), completedBy: userId, chainId, chainSize: ids.length } },
    opts
  );
  if (closed.modifiedCount !== ids.length) {
    throw new HttpError(409, "A request in this chain was closed while completing. The chain swap was not applied.");
  }
}

// All or nothing: a real transaction when the server supports one, otherwise conditional writes with a
// compensating rollback (the same approach as completeSwap).
async function runChain(args) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => applyChain({ ...args, session }));
    return;
  } catch (err) {
    if (!transactionsUnsupported(err)) throw err;
    // Nothing was written: the server refused the very first write of the transaction.
  } finally {
    await session.endSession();
  }

  const applied = [];
  try {
    await applyChain({ ...args, applied });
  } catch (err) {
    for (const move of applied.reverse()) {
      try {
        await StudentSchedule.updateOne(
          { _id: move.scheduleId, group: move.to.group },
          { $set: { group: move.from.group, entries: move.from.entries } }
        );
      } catch (rollbackError) {
        console.error("[swap chains] schedule rollback failed:", rollbackError);
      }
    }
    try {
      await SwapRequest.updateMany(
        { _id: { $in: args.ids }, chainId: args.chainId },
        { $set: { status: "Open", chainId: null, chainSize: null, completedBy: null }, $unset: { completedAt: 1 } }
      );
    } catch (reopenError) {
      console.error("[swap chains] could not reopen the requests:", reopenError);
    }
    throw err;
  }
}

// ---------- POST /api/swaps/chains: confirm a chain ----------
// Body: { swapIds: [myRequestId, ...] } in the order returned by GET /api/swaps/chains.
async function completeChainSwap(req, res, next) {
  try {
    const { swapIds } = req.body || {};
    if (!Array.isArray(swapIds) || swapIds.length < MIN_CHAIN || swapIds.length > MAX_CHAIN) {
      throw new HttpError(400, `A chain must have ${MIN_CHAIN} to ${MAX_CHAIN} swap requests`);
    }
    if (!swapIds.every((id) => mongoose.isValidObjectId(id))) throw new HttpError(400, "Invalid swap id");
    const ids = swapIds.map(String);
    if (new Set(ids).size !== ids.length) throw new HttpError(400, "A request can appear only once in a chain");

    // 1. Revalidate the requests
    await expireStale();
    const found = await SwapRequest.find({ _id: { $in: ids } }).lean();
    if (found.length !== ids.length) throw new HttpError(404, "A request in this chain no longer exists");
    const byId = new Map(found.map((r) => [String(r._id), r]));
    const chain = ids.map((id) => byId.get(id));
    const n = chain.length;

    if (String(chain[0].requester) !== String(req.user._id)) {
      throw new HttpError(403, "A chain must start with your own swap request");
    }
    if (chain.some((r) => r.status !== "Open")) throw new HttpError(409, "A request in this chain is no longer open");
    const { term, courseKey: key } = chain[0];
    if (chain.some((r) => r.term !== term || r.courseKey !== key)) {
      throw new HttpError(400, "Everyone in a chain must be in the same term and take the same courses");
    }
    if (new Set(chain.map((r) => String(r.requester))).size !== n) {
      throw new HttpError(400, "A student can appear only once in a chain");
    }
    if (new Set(chain.map((r) => String(r.currentGroup))).size !== n) {
      throw new HttpError(400, "A group can appear only once in a chain");
    }
    chain.forEach((r, i) => {
      const nextGroup = String(chain[(i + 1) % n].currentGroup);
      if (!(r.desiredGroups || []).some((g) => String(g) === nextGroup)) {
        throw new HttpError(409, "This chain no longer works. Refresh to see the current chains.");
      }
    });

    // 2. Deadline
    const termDoc = await findTermByName(term);
    if (!termDoc) throw new HttpError(404, "Academic term not found");
    await assertBeforeDeadline(termDoc._id, "swap");

    // 3. Revalidate the schedules: processed, still in the request's group, still the same courses
    const schedules = await StudentSchedule.find({ student: { $in: chain.map((r) => r.requester) }, term });
    const scheduleOf = new Map(schedules.map((s) => [String(s.student), s]));
    const snapshots = chain.map((r) => {
      const s = scheduleOf.get(String(r.requester));
      if (!s || s.status !== "processed") throw new HttpError(409, "A schedule in this chain is no longer processed");
      if (String(s.group) !== String(r.currentGroup) || courseKey(s) !== key) {
        throw new HttpError(409, "This chain is out of date. Refresh to see the current chains.");
      }
      return { scheduleId: s._id, studentId: r.requester, group: s.group, entries: s.toObject().entries };
    });
    // Each student takes the place (group + timetable) of the next one in the loop
    const moves = snapshots.map((from, i) => ({ scheduleId: from.scheduleId, from, to: snapshots[(i + 1) % n] }));

    // 4. Claim every request; the first valid execution wins and any other attempt stops here
    const now = new Date();
    const claimed = [];
    const releaseClaims = async () => {
      try {
        await SwapRequest.updateMany(
          { _id: { $in: claimed }, status: "Open", claimedBy: req.user._id },
          { $set: { claimedBy: null }, $unset: { claimedAt: 1 } }
        );
      } catch (err) {
        console.error("[swap chains] could not release the claims:", err);
      }
    };
    for (const r of chain) {
      const ok = await SwapRequest.findOneAndUpdate(
        { _id: r._id, status: "Open", ...unclaimed(now) },
        { $set: { claimedBy: req.user._id, claimedAt: now } }
      );
      if (!ok) {
        await releaseClaims();
        throw new HttpError(409, "A request in this chain was just used by another swap. Refresh and try again.");
      }
      claimed.push(r._id);
    }

    // 5. Move everyone and close every request, all together or not at all
    const chainId = new mongoose.Types.ObjectId();
    try {
      await runChain({ moves, ids: chain.map((r) => r._id), chainId, userId: req.user._id });
    } catch (err) {
      await releaseClaims();
      if (err instanceof HttpError) throw err;
      console.error("[swap chains] completeChainSwap failed, nothing applied:", err);
      throw new HttpError(500, "Failed to complete the chain swap. Nothing was changed.");
    }

    // --- AFTER THE SWAP (it is done; problems here are logged, not rolled back) ---
    let participants = moves.map((m) => ({ studentId: String(m.from.studentId), newGroup: null }));
    try {
      const nameOf = await groupNames(snapshots.map((s) => s.group));
      participants = moves.map((m) => ({
        studentId: String(m.from.studentId),
        newGroup: nameOf.get(String(m.to.group)) ?? null,
      }));
      // Keep User.studyGroup in step with the new groups (the coordinator's student view reads it)
      await Promise.all(
        participants
          .filter((p) => p.newGroup != null)
          .map((p) => User.updateOne({ _id: p.studentId }, { studyGroup: p.newGroup }))
      );
    } catch (err) {
      console.error("[swap chains] could not update User.studyGroup:", err);
    }

    eventBus.emit("swap.chainCompleted", {
      chainId: String(chainId),
      swapIds: ids,
      initiatorId: String(req.user._id),
      participants,
    });

    res.json({
      message: "Chain swap completed successfully",
      chainId,
      size: n,
      newGroup: participants[0].newGroup,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { viewChainSwaps, completeChainSwap, findChains };

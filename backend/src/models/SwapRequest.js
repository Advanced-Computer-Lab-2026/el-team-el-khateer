const mongoose = require("mongoose");

// Owner: M9 | Reqs 35-39: whole-schedule (group) swap requests between normal students.
// One student may have only ONE Open request at a time (enforced by the partial unique index below).
const STATUSES = ["Open", "Completed", "Withdrawn", "Expired"];

const swapRequestSchema = new mongoose.Schema(
  {
    requester: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    term: { type: String, required: true }, // same string as StudentSchedule.term, e.g. "Winter 2026-2027"

    // Auto-filled from the requester's processed schedule (the student cannot edit these).
    currentGroup: { type: mongoose.Schema.Types.ObjectId, ref: "StandardGroup", required: true },
    courseKey: { type: String, required: true }, // sorted course ids joined by "," (exact-subject match)

    desiredGroups: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "StandardGroup" }],
      validate: [(v) => v.length > 0, "Select at least one desired group"],
    },

    status: { type: String, enum: STATUSES, default: "Open" },
    // Set by the one completion that wins the race (req 37); the request stays Open until the exchange is done.
    claimedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    claimedAt: Date,
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    completedAt: Date,
    withdrawnAt: Date,
    expiredAt: Date,

    // Chain swaps: every request completed together in one loop of 3-4 students shares a chainId,
    // and completedBy is the student who confirmed the chain. Both stay null for a direct swap.
    chainId: { type: mongoose.Schema.Types.ObjectId, default: null },
    chainSize: { type: Number, default: null },
  },
  { timestamps: true }
);

// Only one Open request per student - the database enforces it even if two requests arrive together.
swapRequestSchema.index({ requester: 1 }, { unique: true, partialFilterExpression: { status: "Open" } });
// Fast lookup for "open requests I could complete".
swapRequestSchema.index({ status: 1, term: 1, courseKey: 1, desiredGroups: 1 });

const SwapRequest = mongoose.model("SwapRequest", swapRequestSchema);
SwapRequest.STATUSES = STATUSES;
module.exports = SwapRequest;
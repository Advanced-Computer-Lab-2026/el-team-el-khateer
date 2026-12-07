// Owner: M2 | SchedulePal (Sprint 3 extra feature)
// At most N LLM calls per student per hour (SCHEDULEPAL_LIMIT_PER_HOUR in .env, default 10), to keep the API cost
// under control. Only requests that really reach the LLM are counted: empty or too-long text is rejected first.
// In memory, per server process: fine for this project; a real deployment would keep the counter in the database.
const HOUR = 60 * 60 * 1000;
const hits = new Map(); // userId -> timestamps of calls in the last hour

const limit = () => Number(process.env.SCHEDULEPAL_LIMIT_PER_HOUR) || 10;

// Returns true and records the call when the student is under the limit, false otherwise.
function takeSlot(userId, now = Date.now()) {
  const id = String(userId);
  const recent = (hits.get(id) || []).filter((t) => now - t < HOUR);
  if (recent.length >= limit()) {
    hits.set(id, recent);
    return false;
  }
  recent.push(now);
  hits.set(id, recent);
  return true;
}

// Drop students with no call in the last hour so the map does not grow forever.
function prune(now = Date.now()) {
  for (const [id, times] of hits) {
    if (!times.some((t) => now - t < HOUR)) hits.delete(id);
  }
}
setInterval(prune, HOUR).unref(); // unref: never keeps the process (or a test run) alive

module.exports = { takeSlot, prune, _hits: hits };

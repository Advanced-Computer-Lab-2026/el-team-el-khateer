# Event catalog (Sprint 2)

How to use: after your action succeeds, add one line:
`eventBus.emit('<event>', payload)` (import from `services/eventBus`).
`services/notificationListeners.js` turns these into notifications and emails (registered once in `server.js`). It only needs ids: names, course codes and amounts are loaded there. A listener never throws into the request, and every per-record notification is deduplicated.
Ids are Mongo `_id` strings. If you need a new event, add a row here in your PR.

| Event | Emitted by | Payload | Who gets notified |
|---|---|---|---|
| swap.opened | M9 (35) | { swapId, requesterId } | normal students who can complete it (same courses, in a desired group); never the requester |
| swap.completed | M9 (37) | { swapId, requesterId, completerId } | both students |
| swap.chainCompleted | M9 (chain swaps) | { chainId, swapIds, initiatorId, participants: [{ studentId, newGroup }] } | every student in the loop |
| schedule.ready | M1 (80) | { scheduleId, studentId, staffId } | advising student |
| schedule.processed | M1 (81) | { scheduleId, studentId, staffId } | advising student |
| schedule.reopened | M1 (82) | { scheduleId, studentId, staffId, reason } | advising student |
| slotchange.submitted | M9 (40) | { requestId, studentId, advisorId } | advisor |
| slotchange.withdrawn | M9 (42) | { requestId, studentId, advisorId } | advisor |
| slotchange.decided | M7 (48) | { requestId, studentId, decision } | advising student |
| extrahours.requested | M2 (83) | { requestId, studentId, advisorId } | coordinator |
| extrahours.withdrawn | M2 (96) | { requestId, studentId, advisorId } | nobody (emitted for completeness) |
| extrahours.decided | M2 (87) | { requestId, studentId, decision } | student |
| extrahours.paid | M8 (91) | { requestId, studentId, transactionId } | student |
| extrahours.payment_failed | M8 (91, 93) | { requestId, studentId } | student |
| extrahours.deferred | M3 (92) | { requestId, studentId, chargeId } | student |
| extrahours.cancelled | M8 (102, cancel-request) | { requestId, studentId, cancelledBy } | coordinators other than the one who cancelled, only when the request was paid or deferred (refund / charge cancellation needed) |
| extrahours.refunded | M8 (102) | { requestId, studentId, amount, toWallet } | student (toWallet false = an unpaid deferred charge was cancelled) |
| mandatory_removal.requested | M10 (64) | { requestId, studentId, advisorId } | coordinator |
| mandatory_removal.decided | M10 (69) | { requestId, studentId, advisorId, decision } | advisor |
| exit_exam.requested | M3 (108) | { requestId, studentId, advisorId } | coordinator |
| exit_exam.decided | M3 (109) | { requestId, studentId, advisorId, decision } | advisor, student |
| graduation_plan.submitted | M3 (107) | { planId, studentId, advisorId } | coordinator |
| graduation_plan.decided | M4 (113) | { planId, studentId, advisorId, decision } | advisor, student (if accepted) |
| advisor.assigned | not an event: `advisorAssignment.controller` calls `notify(advisorId, 'STUDENT_ASSIGNED')` directly (req 119) | - | advisor |

Graduation-plan payload details: `graduation_plan.submitted` also carries `studentName` and `advisorName` (for the notification text). `graduation_plan.decided` has `decision` = `'accepted'` or `'rejected'` (rejection returns the plan to the advisor as a private draft, so only acceptance notifies the student) and also carries `note` and `studentName`.

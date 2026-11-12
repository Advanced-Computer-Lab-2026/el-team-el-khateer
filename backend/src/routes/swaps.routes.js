const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/auth");
const { authorizeStudentType } = require("../middleware/roles");
const { createSwapRequest, viewMySwaps, withdrawSwap } = require("../controllers/swaps.controller");

// Owner: M9   |   Requirements: 35, 36, 37, 38, 39
// Only normal students belong to groups, so every swap route is normal-student only.
const normalOnly = [protect, authorizeStudentType("normal")];

router.post("/", normalOnly, createSwapRequest);          // 35  POST  /api/swaps
router.get("/me", normalOnly, viewMySwaps);               // 38  GET   /api/swaps/me
router.patch("/:id/withdraw", normalOnly, withdrawSwap);  // 39  PATCH /api/swaps/:id/withdraw

module.exports = router;
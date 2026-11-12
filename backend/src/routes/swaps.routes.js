const express = require("express");
const router = express.Router();
const { protect } = require("../middleware/auth");
const { authorizeStudentType } = require("../middleware/roles");

const { 
  createSwapRequest, 
  viewOpenSwaps, 
  viewMySwaps, 
  withdrawSwap, 
  completeSwap 
} = require("../controllers/swaps.controller");

// Owner: M9   |   Requirements: 35, 36, 37, 38, 39
const normalOnly = [protect, authorizeStudentType("normal")];

router.post("/", normalOnly, createSwapRequest);          // 35
router.get("/open", normalOnly, viewOpenSwaps);           // 36
router.get("/me", normalOnly, viewMySwaps);               // 38
router.patch("/:id/withdraw", normalOnly, withdrawSwap);  // 39
router.patch("/:id/complete", normalOnly, completeSwap);  // 37

module.exports = router;
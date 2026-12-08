
import { Router } from "express";

import {
    getAuctions,
    getAuctionById,
    createAuction,
    placeBid,
    getAuctionBids,
} from "../controllers/auction.controller.js";

import { authenticateToken } from "../middleware/auth.middleware.js";

const router = Router();

// Public routes
router.get("/", getAuctions);
router.get("/:id", getAuctionById);
router.get("/:id/bids", getAuctionBids);

// Protected routes
router.post("/", authenticateToken, createAuction);
router.post("/:id/bids", authenticateToken, placeBid);

export default router;

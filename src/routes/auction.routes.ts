import { Router } from "express";
import {
    getAuctions,
    getAuctionById,
    createAuction,
    placeBid,
    getAuctionBids,
} from "../controllers/auction.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { bidLimiter } from "../middleware/rateLimit.middleware.js";
import { uploadAuctionImage } from "../middleware/upload.middleware.js";

const router = Router();

// Public routes
router.get("/", getAuctions);
router.get("/:id", getAuctionById);
router.get("/:id/bids", getAuctionBids);

// Protected routes
router.post(
    "/",
    authenticateToken,
    uploadAuctionImage,
    createAuction
);

router.post("/:id/bids", authenticateToken, bidLimiter, placeBid);

export default router;

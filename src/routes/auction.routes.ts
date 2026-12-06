import { Router } from "express";
import {
    getAuctions,
    getAuctionById,
    createAuction,
    placeBid,
    getAuctionBids
} from "../controllers/auction.controller.js";

const router = Router();

router.get("/", getAuctions);
router.get("/:id", getAuctionById);
router.get("/:id/bids", getAuctionBids);
router.post("/", createAuction);
router.post("/:id/bids", placeBid);


export default router;

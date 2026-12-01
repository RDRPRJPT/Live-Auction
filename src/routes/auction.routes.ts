import { Router } from "express";
import {
    getAuctions,
    createAuction,
    placeBid
} from "../controllers/auction.controller.js";

const router = Router();

router.get("/", getAuctions);
router.post("/", createAuction);
router.post("/:id/bids", placeBid);

export default router;

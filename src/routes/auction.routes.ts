import { Router } from "express";
import {
    getAuctions,
    createAuction
} from "../controllers/auction.controller.js";

const router = Router();

router.get("/", getAuctions);
router.post("/", createAuction);

export default router;

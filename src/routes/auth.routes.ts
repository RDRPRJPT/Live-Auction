import { Router } from "express";
import {
    register,
    login,
} from "../controllers/auth.controller.js";

import {
    loginLimiter,
    registerLimiter,
} from "../middleware/rateLimit.middleware.js";

const router = Router();

// Public authentication routes with rate limiting.
router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, login);

export default router;
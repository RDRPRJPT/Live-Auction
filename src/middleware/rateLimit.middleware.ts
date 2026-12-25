
import { rateLimit } from "express-rate-limit";

const createRateLimiter = (
    windowMs: number,
    limit: number,
    message: string
) => {
    return rateLimit({
        windowMs,
        limit,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (_req, res) => {
            res.status(429).json({
                success: false,
                message,
            });
        },
    });
};

// Maximum 5 login attempts per 15 minutes.
export const loginLimiter = createRateLimiter(
    15 * 60 * 1000,
    5,
    "Too many login attempts. Please try again after 15 minutes."
);

// Maximum 5 registrations per hour.
export const registerLimiter = createRateLimiter(
    60 * 60 * 1000,
    5,
    "Too many registration attempts. Please try again after an hour."
);

// Maximum 20 bid requests per minute.
export const bidLimiter = createRateLimiter(
    60 * 1000,
    20,
    "Too many bid requests. Please slow down and try again shortly."
);

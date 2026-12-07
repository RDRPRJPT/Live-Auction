import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET: string = process.env.JWT_SECRET ?? "";

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured");
}

declare global {
    namespace Express {
        interface Request {
            user?: {
                userId: number;
            };
        }
    }
}

export function authenticateToken(
    req: Request,
    res: Response,
    next: NextFunction
) {
    const authHeader = req.headers.authorization;

    const token = authHeader?.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : undefined;

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Authentication token required",
        });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);

        if (
            typeof decoded === "string" ||
            typeof decoded.userId !== "number" ||
            !Number.isSafeInteger(decoded.userId) ||
            decoded.userId <= 0
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token",
            });
        }

        req.user = {
            userId: decoded.userId,
        };

        console.log("MIDDLEWARE USER:", req.user);



        next();
    } catch {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired authentication token",
        });
    }
}

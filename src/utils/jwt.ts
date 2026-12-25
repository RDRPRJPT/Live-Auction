
import jwt, { type SignOptions } from "jsonwebtoken";
import ms from "ms";
import type { StringValue } from "ms";

const JWT_SECRET: string = process.env.JWT_SECRET ?? "";

const JWT_EXPIRES_IN: StringValue =
    (process.env.JWT_EXPIRES_IN || "1d") as StringValue;

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured in environment variables");
}

// Validate JWT expiration during application startup.
const expirationInMs = ms(JWT_EXPIRES_IN);

if (
    expirationInMs === undefined ||
    !Number.isFinite(expirationInMs) ||
    expirationInMs <= 0
) {
    throw new Error(
        "JWT_EXPIRES_IN must be a valid positive duration, such as 15m, 1h, or 1d"
    );
}

const signOptions: SignOptions = {
    algorithm: "HS256",
    expiresIn: JWT_EXPIRES_IN,
};

export function generateToken(userId: number): string {
    return jwt.sign(
        { userId },
        JWT_SECRET,
        signOptions
    );
}

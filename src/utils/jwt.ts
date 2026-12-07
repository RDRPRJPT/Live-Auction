import jwt from "jsonwebtoken";

const JWT_SECRET : string = process.env.JWT_SECRET ?? "";

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured in environment variables");
}

export function generateToken(userId: number): string {
    return jwt.sign(
        { userId },
        JWT_SECRET,
        { expiresIn: "1d" }
    );
}

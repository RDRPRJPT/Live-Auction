
import { Request, Response } from "express";
import pool from "../config/db.js";
import bcrypt from "bcryptjs";
import { generateToken } from "../utils/jwt.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidRequestBody(body: unknown): body is Record<string, unknown> {
    return (
        typeof body === "object" &&
        body !== null &&
        !Array.isArray(body)
    );
}

export async function register(req: Request, res: Response) {
    try {
        if (!isValidRequestBody(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request body",
            });
        }

        const { username, email, password } = req.body;

        if (
            typeof username !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Username, email and password are required",
            });
        }

        const normalizedUsername = username.trim();
        const normalizedEmail = email.trim().toLowerCase();

        if (
            normalizedUsername.length < 3 ||
            normalizedUsername.length > 50
        ) {
            return res.status(400).json({
                success: false,
                message: "Username must be between 3 and 50 characters",
            });
        }

        if (
            normalizedEmail.length > 255 ||
            !EMAIL_REGEX.test(normalizedEmail)
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address",
            });
        }

        if (
            password.length < 8 ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters and cannot exceed 72 bytes",
            });
        }

        const existingUser = await pool.query(
            "SELECT id FROM users WHERE LOWER(TRIM(email)) = $1",
            [normalizedEmail]
        );

        if (existingUser.rows.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Email is already registered",
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const result = await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3)
             RETURNING id, username, email, created_at`,
            [normalizedUsername, normalizedEmail, hashedPassword]
        );

        const user = result.rows[0];
        const token = generateToken(user.id);

        return res.status(201).json({
            success: true,
            message: "Registration successful",
            token,
            user,
        });

    } catch (error) {
        const dbError = error as { code?: string };

        // PostgreSQL unique violation: handles concurrent registrations too.
        if (dbError.code === "23505") {
            return res.status(409).json({
                success: false,
                message: "Email is already registered",
            });
        }

        console.error("Registration error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
}

export async function login(req: Request, res: Response) {
    try {
        if (!isValidRequestBody(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request body",
            });
        }

        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid email and password are required",
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        if (
            !normalizedEmail ||
            normalizedEmail.length > 255 ||
            !EMAIL_REGEX.test(normalizedEmail) ||
            !password ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                success: false,
                message: "Valid email and password are required",
            });
        }

        const result = await pool.query(
            `SELECT id, username, email, password
             FROM users
             WHERE LOWER(TRIM(email)) = $1`,
            [normalizedEmail]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        const user = result.rows[0];

        const passwordMatches = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password",
            });
        }

        const token = generateToken(user.id);

        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
            },
        });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error",
        });
    }
}

import { Request, Response } from "express";
import pool from "../config/db.js";

export async function getCurrentUser(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const userId = req.user?.userId;

        if (!userId) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }

        const result = await pool.query(
            `SELECT id, username, email
             FROM users
             WHERE id = $1`,
            [userId]
        );

        if (result.rows.length === 0) {
            res.status(404).json({
                success: false,
                message: "User not found",
            });
            return;
        }

        res.status(200).json({
            success: true,
            user: result.rows[0],
        });
    } catch (error) {
        console.error("Failed to fetch current user:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch current user",
        });
    }
}

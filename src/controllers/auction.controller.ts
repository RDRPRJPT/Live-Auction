
import { Request, Response } from "express";
import pool from "../config/db.js";

interface CreateAuctionRequest {
    sellerId: number;
    title: string;
    description?: string;
    startingPrice: number;
    startTime: string;
    endTime: string;
}

export async function getAuctions(
    req: Request,
    res: Response
): Promise<void> {
    try {
        const result = await pool.query(
            `SELECT *
             FROM auctions
             ORDER BY created_at DESC`
        );

        res.status(200).json({
            success: true,
            auctions: result.rows
        });
    } catch (error) {
        console.error("Failed to fetch auctions:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch auctions"
        });
    }
}

export async function createAuction(
    req: Request<{}, {}, CreateAuctionRequest>,
    res: Response
): Promise<void> {
    try {
        const {
            sellerId,
            title,
            description,
            startingPrice,
            startTime,
            endTime
        } = req.body;

        if (
            !Number.isInteger(sellerId) ||
            typeof title !== "string" ||
            !title.trim() ||
            title.length > 150 ||
            (description !== undefined && typeof description !== "string") ||
            typeof startingPrice !== "number" ||
            !Number.isFinite(startingPrice) ||
            startingPrice <= 0 ||
            typeof startTime !== "string" ||
            typeof endTime !== "string"
        ) {
            res.status(400).json({
                success: false,
                message: "Invalid auction details"
            });
            return;
        }

        const start = new Date(startTime);
        const end = new Date(endTime);

        if (
            Number.isNaN(start.getTime()) ||
            Number.isNaN(end.getTime()) ||
            end <= start
        ) {
            res.status(400).json({
                success: false,
                message: "Invalid auction dates"
            });
            return;
        }

        const result = await pool.query(
            `INSERT INTO auctions
                (seller_id, title, description, starting_price,
                 current_price, start_time, end_time)
             VALUES ($1, $2, $3, $4, $4, $5, $6)
             RETURNING *`,
            [
                sellerId,
                title.trim(),
                description ?? null,
                startingPrice,
                start.toISOString(),
                end.toISOString()
            ]
        );

        res.status(201).json({
            success: true,
            message: "Auction created successfully",
            auction: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to create auction:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create auction"
        });
    }
}
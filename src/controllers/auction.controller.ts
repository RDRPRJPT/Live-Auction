import { Request, Response } from "express";
import pool from "../config/db.js";
import type { PoolClient } from "pg";

interface CreateAuctionRequest {
    sellerId: number;
    title: string;
    description?: string;
    startingPrice: number;
    startTime: string;
    endTime: string;
}

interface PlaceBidRequest {
    bidderId: number;
    amount: number;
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
            typeof endTime !== "string"  ||
            !Number.isInteger(sellerId) ||
            sellerId <= 0 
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
        const sellerResult = await pool.query(
            "SELECT id FROM users WHERE id = $1",
            [sellerId]
        );

        if (sellerResult.rows.length === 0) {
            res.status(404).json({
                success: false,
                message: "Seller not found"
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

export async function placeBid(
    req: Request<{ id: string }, {}, PlaceBidRequest>,
    res: Response
): Promise<void> {
    let client: PoolClient | undefined;
    let transactionStarted = false;

    try {
        const auctionId = Number(req.params.id);
        const { bidderId, amount } = req.body;

        if (
            !Number.isInteger(auctionId) ||
            auctionId <= 0 ||
            !Number.isInteger(bidderId) ||
            bidderId <= 0 ||
            typeof amount !== "number" ||
            !Number.isSafeInteger(amount) ||
            amount <= 0
        ) {
            res.status(400).json({
                success: false,
                message: "Invalid bid details"
            });
            return;
        }

        client = await pool.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        const auctionResult = await client.query(
            `SELECT *
             FROM auctions
             WHERE id = $1
             FOR UPDATE`,
            [auctionId]
        );

        if (auctionResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(404).json({
                success: false,
                message: "Auction not found"
            });
            return;
        }

        const auction = auctionResult.rows[0];

        const bidderResult = await client.query(
            "SELECT id FROM users WHERE id = $1",
            [bidderId]
        );

        if (bidderResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(404).json({
                success: false,
                message: "Bidder not found"
            });
            return;
        }

        if (auction.status !== "active") {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: "Auction is not active"
            });
            return;
        }

        const now = new Date();

        if (new Date(auction.start_time) > now) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: "Auction has not started yet"
            });
            return;
        }

        if (new Date(auction.end_time) <= now) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: "Auction has ended"
            });
            return;
        }

        if (Number(auction.seller_id) === bidderId) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: "You cannot bid on your own auction"
            });
            return;
        }

        const minimumBid = Number(auction.current_price) + 100;

        if (amount < minimumBid) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: `Minimum bid amount is ${minimumBid}`
            });
            return;
        }

        const bidResult = await client.query(
            `INSERT INTO bids (auction_id, bidder_id, amount)
             VALUES ($1, $2, $3)
             RETURNING *`,
            [auctionId, bidderId, amount]
        );

        await client.query(
            `UPDATE auctions
             SET current_price = $1
             WHERE id = $2`,
            [amount, auctionId]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        res.status(201).json({
            success: true,
            message: "Bid placed successfully",
            bid: bidResult.rows[0]
        });

    } catch (error) {
        console.error("Failed to place bid:", error);

        if (client && transactionStarted) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error("Transaction rollback failed:", rollbackError);
            }
        }

        res.status(500).json({
            success: false,
            message: "Failed to place bid"
        });

    } finally {
        client?.release();
    }
}

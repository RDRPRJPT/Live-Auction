import { Request, Response } from "express";
import pool from "../config/db.js";
import type { PoolClient } from "pg";
import type { Server } from "socket.io";

interface CreateAuctionRequest {
    title: string;
    description?: string;
    startingPrice: number;
    startTime: string;
    endTime: string;
}

interface PlaceBidRequest {
    amount: number;
}



async function syncAuctionStatuses(): Promise<void> {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Finalize every expired, non-cancelled auction exactly once.
        await client.query(`
            UPDATE auctions a
            SET
                status = 'ended',
                winner_id = (
                    SELECT b.bidder_id
                    FROM bids b
                    WHERE b.auction_id = a.id
                    ORDER BY b.amount DESC, b.created_at ASC, b.id ASC
                    LIMIT 1
                )
            WHERE a.status NOT IN ('ended', 'cancelled')
              AND a.end_time <= NOW()
        `);

        // Update auctions that have not started yet.
        await client.query(`
            UPDATE auctions
            SET status = 'scheduled'
            WHERE status NOT IN ('ended', 'cancelled')
              AND start_time > NOW()
        `);

        // Activate currently running auctions.
        await client.query(`
            UPDATE auctions
            SET status = 'active'
            WHERE status NOT IN ('ended', 'cancelled')
              AND start_time <= NOW()
              AND end_time > NOW()
        `);

        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}



export async function getAuctions(
    req: Request,
    res: Response
): Promise<void> {
    try {
        await syncAuctionStatuses();
        const result = await pool.query(
            `SELECT
                a.*,
                COUNT(b.id)::int AS bid_count
             FROM auctions a
             LEFT JOIN bids b ON a.id = b.auction_id
             GROUP BY a.id
             ORDER BY a.created_at DESC`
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




export async function getAuctionById(
    req: Request<{ id: string }>,
    res: Response
): Promise<void> {
    try {
        await syncAuctionStatuses();

        const auctionId = Number(req.params.id);

        if (!Number.isInteger(auctionId) || auctionId <= 0) {
            res.status(400).json({
                success: false,
                message: "Invalid auction ID"
            });
            return;
        }

        const result = await pool.query(
            `SELECT
                a.*,
                COUNT(b.id)::int AS bid_count,

                (
                    SELECT json_build_object(
                        'username', u.username,
                        'amount', highest_bid.amount
                    )
                    FROM bids highest_bid
                    JOIN users u ON u.id = highest_bid.bidder_id
                    WHERE highest_bid.auction_id = a.id
                    ORDER BY highest_bid.amount DESC,
                             highest_bid.created_at DESC
                    LIMIT 1
                ) AS highest_bidder,

                (
                    SELECT json_build_object(
                        'id', winner.id,
                        'username', winner.username
                    )
                    FROM users winner
                    WHERE winner.id = a.winner_id
                ) AS winner

            FROM auctions a
            LEFT JOIN bids b ON a.id = b.auction_id
            WHERE a.id = $1
            GROUP BY a.id`,
            [auctionId]
        );

        if (result.rows.length === 0) {
            res.status(404).json({
                success: false,
                message: "Auction not found"
            });
            return;
        }

        res.status(200).json({
            success: true,
            auction: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to fetch auction:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch auction"
        });
    }
}


export async function getAuctionBids(
    req: Request<{ id: string }>,
    res: Response
): Promise<void> {
    try {
        await syncAuctionStatuses();
        const auctionId = Number(req.params.id);

        if (!Number.isInteger(auctionId) || auctionId <= 0) {
            res.status(400).json({
                success: false,
                message: "Invalid auction ID"
            });
            return;
        }

        const auctionResult = await pool.query(
            "SELECT id FROM auctions WHERE id = $1",
            [auctionId]
        );

        if (auctionResult.rows.length === 0) {
            res.status(404).json({
                success: false,
                message: "Auction not found"
            });
            return;
        }

        const result = await pool.query(
            `SELECT
                b.id,
                b.amount,
                b.created_at,
                u.username AS bidder_username
             FROM bids b
             JOIN users u ON b.bidder_id = u.id
             WHERE b.auction_id = $1
             ORDER BY b.created_at DESC`,
            [auctionId]
        );

        res.status(200).json({
            success: true,
            bids: result.rows
        });

    } catch (error) {
        console.error("Failed to fetch auction bids:", error);

        res.status(500).json({
            success: false,
            message: "Failed to fetch auction bids"
        });
    }
}


export async function createAuction(
    req: Request<{}, {}, CreateAuctionRequest>,
    res: Response
): Promise<void> {
    try {
        const {
            title,
            description,
            startingPrice,
            startTime,
            endTime
        } = req.body;
        const sellerId = req.user?.userId;

        if (!sellerId) {
            res.status(401).json({
                success: false,
                message: "Authentication required"
            });
            return;
        }

        if (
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
        const { amount } = req.body;
        const bidderId = req.user?.userId;

        if (!bidderId) {
            res.status(401).json({
                success: false,
                message: "Authentication required"
            });
            return;
        }

        if (
            !Number.isInteger(auctionId) ||
            auctionId <= 0 ||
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
        await syncAuctionStatuses();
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
            "SELECT id, username FROM users WHERE id = $1",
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

        if (auction.status !== "active") {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: "Auction is not active"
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

        // Broadcast only after the transaction commits successfully.
        const io = req.app.get("io") as Server | undefined;

        io?.to(`auction:${auctionId}`).emit("newBid", {
            bid: {
                ...bidResult.rows[0],
                bidder_username: bidderResult.rows[0].username
            },
            currentPrice: amount
        });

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


import cloudinary from "../config/cloudinary.js";
import { Request, Response } from "express";
import pool from "../config/db.js";
import type { PoolClient } from "pg";
import type { Server } from "socket.io";
import { syncAuctionStatuses } from "../services/auction.lifecycle.js";

interface CreateAuctionRequest {
    title: string;
    description?: string;
    startingPrice: number | string;
    startTime: string;
    endTime: string;
}

interface PlaceBidRequest {
    amount: number;
}

interface CloudinaryUploadResult {
    imageUrl: string;
    publicId: string;
}

const MAX_NUMERIC_12_2 = 9999999999.99;
const MAX_DESCRIPTION_LENGTH = 5000;

// Validate that request bodies are plain objects, not null or arrays.
function isValidRequestBody(
    body: unknown
): body is Record<string, unknown> {
    return (
        typeof body === "object" &&
        body !== null &&
        !Array.isArray(body)
    );
}

// Accept only positive, safe integer IDs.
function parsePositiveId(value: string | undefined): number | null {
    if (!value || !/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const id = Number(value);

    return Number.isSafeInteger(id) ? id : null;
}

// Validate positive numeric(12,2) values.
function isValidPrice(value: unknown): value is number {
    return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value > 0 &&
        value <= MAX_NUMERIC_12_2 &&
        Math.abs(value * 100 - Math.round(value * 100)) < 0.0000001
    );
}

// Upload an image and retain its Cloudinary public ID for cleanup.
function uploadAuctionImageToCloudinary(
    file: Express.Multer.File
): Promise<CloudinaryUploadResult> {
    return new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
            {
                folder: "bid-house/auctions",
                resource_type: "image",
            },
            (error, result) => {
                if (error || !result) {
                    reject(error ?? new Error("Image upload failed"));
                    return;
                }

                resolve({
                    imageUrl: result.secure_url,
                    publicId: result.public_id,
                });
            }
        );

        uploadStream.end(file.buffer);
    });
}

// Delete an uploaded image if its database operation fails.
async function deleteAuctionImageFromCloudinary(
    publicId: string
): Promise<void> {
    const result = await cloudinary.uploader.destroy(
        publicId,
        {
            resource_type: "image",
            type: "upload",
        }
    );

    if (result.result !== "ok" && result.result !== "not found") {
        throw new Error(
            `Cloudinary image cleanup returned: ${result.result}`
        );
    }
}

// --------------------------------------------------
// GET ALL AUCTIONS
// --------------------------------------------------

export async function getAuctions(
    req: Request,
    res: Response
): Promise<void> {
    try {
        await syncAuctionStatuses(
            req.app.get("io") as Server | undefined
        );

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

// --------------------------------------------------
// GET AUCTION BY ID
// --------------------------------------------------

export async function getAuctionById(
    req: Request<{ id: string }>,
    res: Response
): Promise<void> {
    try {
        const auctionId = parsePositiveId(req.params.id);

        if (auctionId === null) {
            res.status(400).json({
                success: false,
                message: "Invalid auction ID"
            });
            return;
        }

        await syncAuctionStatuses(
            req.app.get("io") as Server | undefined
        );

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
             LEFT JOIN bids b ON b.auction_id = a.id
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

// --------------------------------------------------
// GET BIDS FOR AN AUCTION
// --------------------------------------------------

export async function getAuctionBids(
    req: Request<{ id: string }>,
    res: Response
): Promise<void> {
    try {
        const auctionId = parsePositiveId(req.params.id);

        if (auctionId === null) {
            res.status(400).json({
                success: false,
                message: "Invalid auction ID"
            });
            return;
        }

        await syncAuctionStatuses(
            req.app.get("io") as Server | undefined
        );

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
             JOIN users u ON u.id = b.bidder_id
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

// --------------------------------------------------
// CREATE AUCTION
// --------------------------------------------------

export async function createAuction(
    req: Request<{}, {}, CreateAuctionRequest>,
    res: Response
): Promise<void> {
    let uploadedImagePublicId: string | null = null;

    try {
        const sellerId = req.user?.userId;

        if (!sellerId) {
            res.status(401).json({
                success: false,
                message: "Authentication required",
            });
            return;
        }

        const body: unknown = req.body;

        if (!isValidRequestBody(body)) {
            res.status(400).json({
                success: false,
                message: "Invalid request body",
            });
            return;
        }

        const {
            title,
            description,
            startingPrice,
            startTime,
            endTime,
        } = body;

        // Convert multipart form price strings into numbers.
        const parsedStartingPrice =
            typeof startingPrice === "number"
                ? startingPrice
                : typeof startingPrice === "string" &&
                    startingPrice.trim() !== ""
                    ? Number(startingPrice)
                    : NaN;

        if (
            typeof title !== "string" ||
            !title.trim() ||
            title.trim().length > 150 ||

            (
                description !== undefined &&
                (
                    typeof description !== "string" ||
                    description.length > MAX_DESCRIPTION_LENGTH
                )
            ) ||

            !isValidPrice(parsedStartingPrice) ||

            typeof startTime !== "string" ||
            !startTime.trim() ||

            typeof endTime !== "string" ||
            !endTime.trim()
        ) {
            res.status(400).json({
                success: false,
                message: "Invalid auction details",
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
                message: "Invalid auction dates",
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
                message: "Seller not found",
            });
            return;
        }

        // Upload the optional image to Cloudinary.
        let imageUrl: string | null = null;

        if (req.file) {
            const uploadResult =
                await uploadAuctionImageToCloudinary(req.file);

            imageUrl = uploadResult.imageUrl;
            uploadedImagePublicId = uploadResult.publicId;
        }

        const result = await pool.query(
            `INSERT INTO auctions
                (seller_id, title, description, starting_price,
                 current_price, start_time, end_time, image_url)
             VALUES ($1, $2, $3, $4, $4, $5, $6, $7)
             RETURNING *`,
            [
                sellerId,
                title.trim(),
                description === undefined ? null : description,
                parsedStartingPrice,
                start.toISOString(),
                end.toISOString(),
                imageUrl,
            ]
        );

        // Database insertion succeeded. Keep the Cloudinary image.
        uploadedImagePublicId = null;

        res.status(201).json({
            success: true,
            message: "Auction created successfully",
            auction: result.rows[0],
        });

    } catch (error) {
        console.error("Failed to create auction:", error);

        // Remove the uploaded image if auction creation failed.
        if (uploadedImagePublicId) {
            try {
                await deleteAuctionImageFromCloudinary(
                    uploadedImagePublicId
                );
            } catch (cleanupError) {
                console.error(
                    "Failed to clean up orphaned Cloudinary image:",
                    cleanupError
                );
            }
        }

        res.status(500).json({
            success: false,
            message: "Failed to create auction",
        });
    }
}

// --------------------------------------------------
// PLACE BID
// --------------------------------------------------

export async function placeBid(
    req: Request<{ id: string }, {}, PlaceBidRequest>,
    res: Response
): Promise<void> {
    let client: PoolClient | undefined;
    let transactionStarted = false;

    try {
        const auctionId = parsePositiveId(req.params.id);
        const bidderId = req.user?.userId;

        if (!bidderId) {
            res.status(401).json({
                success: false,
                message: "Authentication required"
            });
            return;
        }

        if (auctionId === null) {
            res.status(400).json({
                success: false,
                message: "Invalid bid details"
            });
            return;
        }

        const body: unknown = req.body;

        if (!isValidRequestBody(body)) {
            res.status(400).json({
                success: false,
                message: "Invalid bid details"
            });
            return;
        }

        const { amount } = body;

        if (
            typeof amount !== "number" ||
            !Number.isSafeInteger(amount) ||
            amount <= 0 ||
            amount > MAX_NUMERIC_12_2
        ) {
            res.status(400).json({
                success: false,
                message: "Invalid bid details"
            });
            return;
        }

        await syncAuctionStatuses(
            req.app.get("io") as Server | undefined
        );

        client = await pool.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        // Lock the auction row to prevent simultaneous bid conflicts.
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

        // Minimum bid increment remains ₹100.
        const minimumBid = Number(auction.current_price) + 100;

        if (
            !Number.isFinite(minimumBid) ||
            minimumBid > MAX_NUMERIC_12_2
        ) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: "Maximum bid limit has been reached"
            });
            return;
        }

        if (amount < minimumBid) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            res.status(400).json({
                success: false,
                message: `Minimum bid amount is ${minimumBid}`
            });
            return;
        }

        // Return only the fields required by the application.
        const bidResult = await client.query(
            `INSERT INTO bids (auction_id, bidder_id, amount)
             VALUES ($1, $2, $3)
             RETURNING id, auction_id, bidder_id, amount, created_at`,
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

        // Broadcast only explicitly selected public fields after commit.
        const bid = bidResult.rows[0];

        const io = req.app.get("io") as Server | undefined;

        io?.to(`auction:${auctionId}`).emit("newBid", {
            bid: {
                id: bid.id,
                auction_id: bid.auction_id,
                bidder_id: bid.bidder_id,
                amount: bid.amount,
                created_at: bid.created_at,
                bidder_username: bidderResult.rows[0].username
            },
            currentPrice: amount
        });

        res.status(201).json({
            success: true,
            message: "Bid placed successfully",
            bid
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

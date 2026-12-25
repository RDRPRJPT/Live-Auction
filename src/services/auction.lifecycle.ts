
import pool from "../config/db.js";
import type { Server } from "socket.io";

export async function syncAuctionStatuses(
    io?: Server
): Promise<void> {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Finalize expired auctions and determine their winners.
        const endedAuctions = await client.query<{
            id: number;
            winner_id: number | null;
            current_price: string;
        }>(`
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
            RETURNING a.id, a.winner_id, a.current_price
        `);

        // Mark auctions that have not started yet.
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

        // Notify connected users only after the transaction commits.
        for (const auction of endedAuctions.rows) {
            io?.to(`auction:${auction.id}`).emit("auctionEnded", {
                auctionId: auction.id,
                winnerId: auction.winner_id,
                finalPrice: auction.current_price,
            });
        }

        if (endedAuctions.rows.length > 0) {
            console.log(
                `Finalized ${endedAuctions.rows.length} auction(s).`
            );
        }
    } catch (error) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackError) {
            console.error(
                "Auction lifecycle rollback failed:",
                rollbackError
            );
        }

        // Preserve and propagate the original error.
        throw error;
    } finally {
        client.release();
    }
}

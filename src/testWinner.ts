
import pool from "./config/db.js";

async function testWinner() {
    const client = await pool.connect();

    let auctionWithBidsId: number | undefined;
    let auctionWithoutBidsId: number | undefined;

    try {
        await client.query("BEGIN");

        const users = await client.query(
            "SELECT id FROM users ORDER BY id LIMIT 2"
        );

        if (users.rows.length < 2) {
            throw new Error("At least two users are required.");
        }

        const sellerId = users.rows[0].id;
        const bidderId = users.rows[1].id;

        // Scenario 1: Expired auction with bids.
        const firstAuction = await client.query(
            `INSERT INTO auctions (
                seller_id, title, starting_price, current_price,
                start_time, end_time, status
            )
            VALUES (
                $1, 'TEMP Winner Test', 100, 300,
                NOW() - INTERVAL '2 hours',
                NOW() - INTERVAL '1 hour',
                'active'
            )
            RETURNING id`,
            [sellerId]
        );

        auctionWithBidsId = firstAuction.rows[0].id;

        await client.query(
            `INSERT INTO bids (auction_id, bidder_id, amount)
             VALUES ($1, $2, 200), ($1, $2, 300)`,
            [auctionWithBidsId, bidderId]
        );

        // Scenario 2: Expired auction without bids.
        const secondAuction = await client.query(
            `INSERT INTO auctions (
                seller_id, title, starting_price, current_price,
                start_time, end_time, status
            )
            VALUES (
                $1, 'TEMP No Bid Test', 100, 100,
                NOW() - INTERVAL '2 hours',
                NOW() - INTERVAL '1 hour',
                'active'
            )
            RETURNING id`,
            [sellerId]
        );

        auctionWithoutBidsId = secondAuction.rows[0].id;

        // Trigger synchronization through the same SQL logic.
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
            WHERE a.id IN ($1, $2)
              AND a.end_time <= NOW()
        `, [auctionWithBidsId, auctionWithoutBidsId]);

        const results = await client.query(
            `SELECT id, status, winner_id
             FROM auctions
             WHERE id IN ($1, $2)
             ORDER BY id`,
            [auctionWithBidsId, auctionWithoutBidsId]
        );

        console.table(results.rows);

        await client.query("ROLLBACK");
        console.log("Test completed. Temporary records rolled back.");
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Test failed:", error);
    } finally {
        client.release();
        await pool.end();
    }
}

testWinner();

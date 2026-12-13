
require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
});

async function mergeUsers() {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Lock both accounts while merging.
        const users = await client.query(`
            SELECT id, username, email
            FROM users
            WHERE id IN (3, 4)
            ORDER BY id
            FOR UPDATE
        `);

        if (users.rows.length !== 2) {
            throw new Error("Expected both user accounts (IDs 3 and 4).");
        }

        const duplicate = users.rows.find(user => user.id === 3);
        const survivor = users.rows.find(user => user.id === 4);

        if (
            duplicate.email.trim().toLowerCase() !==
            survivor.email.trim().toLowerCase()
        ) {
            throw new Error("The two accounts do not have matching emails.");
        }

        // Confirm user 3 has no auction ownership or winner references.
        const references = await client.query(`
            SELECT
                (SELECT COUNT(*) FROM auctions WHERE seller_id = 3) AS auctions_created,
                (SELECT COUNT(*) FROM auctions WHERE winner_id = 3) AS auctions_won
        `);

        if (
            Number(references.rows[0].auctions_created) > 0 ||
            Number(references.rows[0].auctions_won) > 0
        ) {
            throw new Error("Duplicate account owns or has won an auction.");
        }

        // Transfer all bids to surviving account ID 4.
        const transferred = await client.query(`
            UPDATE bids
            SET bidder_id = 4
            WHERE bidder_id = 3
            RETURNING id
        `);

        // Remove duplicate account.
        await client.query("DELETE FROM users WHERE id = 3");

        // Normalize surviving email.
        await client.query(`
            UPDATE users
            SET email = LOWER(TRIM(email))
            WHERE id = 4
        `);

        // Prevent duplicate emails, including case/whitespace variations.
        await client.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS users_email_normalized_unique
            ON users (LOWER(TRIM(email)))
        `);

        await client.query("COMMIT");

        console.log("Account merge successful.");
        console.log("Surviving user ID: 4");
        console.log("Transferred bids:", transferred.rowCount);
        console.log("Duplicate user ID 3 removed.");
        console.log("Unique normalized email index created.");

    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Merge failed. Transaction rolled back:", error);
    } finally {
        client.release();
        await pool.end();
    }
}

mergeUsers();

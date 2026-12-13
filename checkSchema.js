
require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
});

async function safetyCheck() {
    try {
        console.log("\n--- Foreign keys referencing users ---");

        const foreignKeys = await pool.query(`
            SELECT
                kcu.table_name,
                kcu.column_name,
                ccu.column_name AS referenced_column,
                tc.constraint_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
                ON tc.constraint_name = kcu.constraint_name
                AND tc.constraint_schema = kcu.constraint_schema
            JOIN information_schema.constraint_column_usage ccu
                ON tc.constraint_name = ccu.constraint_name
                AND tc.constraint_schema = ccu.constraint_schema
            WHERE tc.constraint_type = 'FOREIGN KEY'
              AND ccu.table_name = 'users'
            ORDER BY kcu.table_name;
        `);

        console.table(foreignKeys.rows);

        console.log("\n--- Duplicate normalized emails ---");

        const duplicates = await pool.query(`
            SELECT LOWER(TRIM(email)) AS normalized_email, COUNT(*) AS count
            FROM users
            GROUP BY LOWER(TRIM(email))
            HAVING COUNT(*) > 1;
        `);

        console.table(duplicates.rows);

    } catch (error) {
        console.error(error);
    } finally {
        await pool.end();
    }
}

safetyCheck();

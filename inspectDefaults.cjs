const pool = require("./dist/config/db.js").default;

async function main() {
    const defaults = await pool.query(`
        SELECT table_name, column_name, column_default
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name IN ('users', 'auctions', 'bids')
        ORDER BY table_name, ordinal_position;
    `);

    const indexes = await pool.query(`
        SELECT tablename, indexname, indexdef
        FROM pg_indexes
        WHERE schemaname = 'public'
        ORDER BY tablename, indexname;
    `);

    console.log("COLUMN DEFAULTS:");
    console.table(defaults.rows);

    console.log("INDEXES:");
    console.table(indexes.rows);

    await pool.end();
}

main().catch(console.error);

const pool = require("./dist/config/db.js").default;

async function main() {
    const result = await pool.query(`
        SELECT
            conrelid::regclass AS table_name,
            conname AS constraint_name,
            pg_get_constraintdef(oid) AS definition
        FROM pg_constraint
        WHERE connamespace = 'public'::regnamespace
        ORDER BY conrelid::regclass::text, contype;
    `);

    console.table(result.rows);
    await pool.end();
}

main().catch(async error => {
    console.error(error);
    await pool.end();
});

const pool = require("../dist/config/db.js").default;

describe("Database connection", () => {
    afterAll(async () => {
        await pool.end();
    });

    test("connects to the test database", async () => {
        const result = await pool.query(
            "SELECT current_database() AS name"
        );

        expect(result.rows[0].name).toBe("live_auction_test");
    });
});
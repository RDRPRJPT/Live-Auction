
require("dotenv").config();

const pool = require("../dist/config/db.js").default;
const {
    syncAuctionStatuses,
} = require("../dist/services/auction.lifecycle.js");

let sellerId;
let bidderId;

async function createAuction({
    title = "Lifecycle Test Auction",
    startOffset = -60 * 60 * 1000,
    endOffset = 60 * 60 * 1000,
    status = "active",
} = {}) {
    const result = await pool.query(
        `INSERT INTO auctions (
            seller_id, title, starting_price, current_price,
            start_time, end_time, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id`,
        [
            sellerId,
            title,
            1000,
            1000,
            new Date(Date.now() + startOffset),
            new Date(Date.now() + endOffset),
            status,
        ]
    );

    return result.rows[0].id;
}

async function createBid(auctionId, amount, bidder, createdAt) {
    await pool.query(
        `INSERT INTO bids (
            auction_id, bidder_id, amount, created_at
        )
        VALUES ($1, $2, $3, $4)`,
        [auctionId, bidder, amount, createdAt]
    );
}

describe("Auction Lifecycle Service", () => {
    beforeAll(async () => {
        const result = await pool.query(
            "SELECT current_database() AS name"
        );

        if (result.rows[0].name !== "live_auction_test") {
            throw new Error(
                "Tests must only run on live_auction_test"
            );
        }
    });

    beforeEach(async () => {
        await pool.query(
            "TRUNCATE bids, auctions, users RESTART IDENTITY CASCADE"
        );

        const seller = await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3) RETURNING id`,
            ["Lifecycle Seller", "lifecycle-seller@test.com", "test"]
        );

        sellerId = seller.rows[0].id;

        const bidder = await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3) RETURNING id`,
            ["Lifecycle Bidder", "lifecycle-bidder@test.com", "test"]
        );

        bidderId = bidder.rows[0].id;
    });

    afterAll(async () => {
        await pool.end();
    });

    test("marks future auctions as scheduled", async () => {
        const auctionId = await createAuction({
            startOffset: 60 * 60 * 1000,
            endOffset: 2 * 60 * 60 * 1000,
            status: "active",
        });

        await syncAuctionStatuses();

        const result = await pool.query(
            "SELECT status FROM auctions WHERE id = $1",
            [auctionId]
        );

        expect(result.rows[0].status).toBe("scheduled");
    });

    test("activates auctions that are currently running", async () => {
        const auctionId = await createAuction({
            startOffset: -60 * 60 * 1000,
            endOffset: 60 * 60 * 1000,
            status: "scheduled",
        });

        await syncAuctionStatuses();

        const result = await pool.query(
            "SELECT status FROM auctions WHERE id = $1",
            [auctionId]
        );

        expect(result.rows[0].status).toBe("active");
    });

    test("ends expired auctions and selects the highest bidder", async () => {
        const auctionId = await createAuction({
            endOffset: -60 * 1000,
        });

        await createBid(
            auctionId,
            1500,
            bidderId,
            new Date(Date.now() - 3 * 60 * 1000)
        );

        await createBid(
            auctionId,
            2000,
            sellerId,
            new Date(Date.now() - 2 * 60 * 1000)
        );

        await syncAuctionStatuses();

        const result = await pool.query(
            `SELECT status, winner_id, current_price
             FROM auctions WHERE id = $1`,
            [auctionId]
        );

        expect(result.rows[0].status).toBe("ended");
        expect(result.rows[0].winner_id).toBe(sellerId);
        expect(Number(result.rows[0].current_price)).toBe(1000);
    });

    test("selects the earliest bidder when highest bids are equal", async () => {
        const auctionId = await createAuction({
            endOffset: -60 * 1000,
        });

        await createBid(
            auctionId,
            2000,
            bidderId,
            new Date(Date.now() - 2 * 60 * 1000)
        );

        await createBid(
            auctionId,
            2000,
            sellerId,
            new Date(Date.now() - 1 * 60 * 1000)
        );

        await syncAuctionStatuses();

        const result = await pool.query(
            "SELECT winner_id FROM auctions WHERE id = $1",
            [auctionId]
        );

        expect(result.rows[0].winner_id).toBe(bidderId);
    });

    test("ends auctions without bids and leaves winner_id null", async () => {
        const auctionId = await createAuction({
            endOffset: -60 * 1000,
        });

        await syncAuctionStatuses();

        const result = await pool.query(
            `SELECT status, winner_id
             FROM auctions WHERE id = $1`,
            [auctionId]
        );

        expect(result.rows[0].status).toBe("ended");
        expect(result.rows[0].winner_id).toBeNull();
    });

    test.each(["ended", "cancelled"])(
        "does not change an already %s auction",
        async (status) => {
            const auctionId = await createAuction({
                endOffset: -60 * 1000,
                status,
            });

            await syncAuctionStatuses();

            const result = await pool.query(
                "SELECT status FROM auctions WHERE id = $1",
                [auctionId]
            );

            expect(result.rows[0].status).toBe(status);
        }
    );

    test("broadcasts auctionEnded after finalizing an auction", async () => {
        const auctionId = await createAuction({
            endOffset: -60 * 1000,
        });

        const emit = jest.fn();

        const io = {
            to: jest.fn(() => ({ emit })),
        };

        await syncAuctionStatuses(io);

        expect(io.to).toHaveBeenCalledWith(`auction:${auctionId}`);

        expect(emit).toHaveBeenCalledWith(
            "auctionEnded",
            expect.objectContaining({
                auctionId,
                winnerId: null,
            })
        );

        const result = await pool.query(
            "SELECT status FROM auctions WHERE id = $1",
            [auctionId]
        );

        expect(result.rows[0].status).toBe("ended");
    });

    
    test("commits the transaction before broadcasting auctionEnded", async () => {
        const auctionId = await createAuction({
            endOffset: -60 * 1000,
        });

        const client = await pool.connect();
        const originalQuery = client.query.bind(client);

        let committed = false;
        let committedAtNotification = false;

        const querySpy = jest
            .spyOn(client, "query")
            .mockImplementation(async (...args) => {
                const result = await originalQuery(...args);

                if (
                    typeof args[0] === "string" &&
                    args[0].trim() === "COMMIT"
                ) {
                    committed = true;
                }

                return result;
            });

        const connectSpy = jest
            .spyOn(pool, "connect")
            .mockResolvedValue(client);

        const emit = jest.fn(() => {
            committedAtNotification = committed;
        });

        const io = {
            to: jest.fn(() => ({ emit })),
        };

        try {
            await syncAuctionStatuses(io);

            expect(emit).toHaveBeenCalled();
            expect(committedAtNotification).toBe(true);

            expect(io.to).toHaveBeenCalledWith(
                `auction:${auctionId}`
            );
        } finally {
            querySpy.mockRestore();
            connectSpy.mockRestore();
        }
    });


    test("rolls back failed transactions without broadcasting", async () => {
        const queries = [];
        const release = jest.fn();

        const fakeClient = {
            query: jest.fn(async (sql) => {
                queries.push(sql.trim());

                if (sql.includes("UPDATE auctions a")) {
                    throw new Error("Simulated database failure");
                }

                return { rows: [] };
            }),
            release,
        };

        const connectSpy = jest
            .spyOn(pool, "connect")
            .mockResolvedValue(fakeClient);

        const emit = jest.fn();

        const io = {
            to: jest.fn(() => ({ emit })),
        };

        try {
            await expect(
                syncAuctionStatuses(io)
            ).rejects.toThrow("Simulated database failure");

            expect(queries).toContain("BEGIN");
            expect(queries).toContain("ROLLBACK");
            expect(queries).not.toContain("COMMIT");

            expect(emit).not.toHaveBeenCalled();
            expect(release).toHaveBeenCalledTimes(1);
        } finally {
            connectSpy.mockRestore();
        }
    });

});

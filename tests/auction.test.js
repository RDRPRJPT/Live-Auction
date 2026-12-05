
const request = require("supertest");
const app = require("../dist/app.js").default;
const pool = require("../dist/config/db.js").default;

let sellerId;
let bidderId;
let auctionId;

describe("Auction API", () => {
    beforeAll(async () => {
        const result = await pool.query(
            "SELECT current_database() AS name"
        );

        if (result.rows[0].name !== "live_auction_test") {
            throw new Error("Tests must only run on live_auction_test");
        }
    });

    beforeEach(async () => {
        await pool.query(
            "TRUNCATE bids, auctions, users RESTART IDENTITY CASCADE"
        );

        const seller = await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3) RETURNING id`,
            ["Test Seller", "seller@test.com", "test-password"]
        );

        sellerId = seller.rows[0].id;

        const bidder = await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3) RETURNING id`,
            ["Test Bidder", "bidder@test.com", "test-password"]
        );

        bidderId = bidder.rows[0].id;

        const auction = await pool.query(
            `INSERT INTO auctions
                (seller_id, title, starting_price, current_price,
                 start_time, end_time, status)
             VALUES ($1, $2, $3, $4, NOW() - INTERVAL '1 hour',
                     NOW() + INTERVAL '1 hour', 'active')
             RETURNING id`,
            [sellerId, "Test Gaming Laptop", 25000, 25000]
        );

        auctionId = auction.rows[0].id;
    });

    afterAll(async () => {
        await pool.end();
    });

    test("creates an auction successfully", async () => {
        const startTime = new Date(Date.now() + 60_000).toISOString();
        const endTime = new Date(Date.now() + 3_600_000).toISOString();

        const response = await request(app)
            .post("/api/auctions")
            .send({
                sellerId,
                title: "Test Gaming Laptop",
                description: "A laptop created during testing",
                startingPrice: 25000,
                startTime,
                endTime
            });

        expect(response.status).toBe(201);
        expect(response.body.success).toBe(true);
        expect(response.body.auction.title).toBe("Test Gaming Laptop");
        expect(Number(response.body.auction.starting_price)).toBe(25000);
        expect(Number(response.body.auction.current_price)).toBe(25000);
    });

    test("rejects invalid auction details", async () => {
        const response = await request(app)
            .post("/api/auctions")
            .send({
                sellerId,
                title: "",
                startingPrice: -100,
                startTime: "invalid-date",
                endTime: "invalid-date"
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("fetches the list of auctions", async () => {
        const startTime = new Date(Date.now() + 60_000).toISOString();
        const endTime = new Date(Date.now() + 3_600_000).toISOString();

        await request(app)
            .post("/api/auctions")
            .send({
                sellerId,
                title: "Test Auction",
                startingPrice: 5000,
                startTime,
                endTime
            });

        const response = await request(app)
            .get("/api/auctions");

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.auctions).toHaveLength(2);
    });

    test("persists the created auction in PostgreSQL", async () => {
        const startTime = new Date(Date.now() + 60_000).toISOString();
        const endTime = new Date(Date.now() + 3_600_000).toISOString();

        await request(app)
            .post("/api/auctions")
            .send({
                sellerId,
                title: "Database Persistence Test",
                startingPrice: 10000,
                startTime,
                endTime
            });

        const result = await pool.query(
            "SELECT * FROM auctions WHERE title = $1",
            ["Database Persistence Test"]
        );

        expect(result.rows).toHaveLength(1);
        expect(result.rows[0].seller_id).toBe(sellerId);
    });

    test("accepts a valid bid", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId,
                amount: 25100
            });

        expect(response.status).toBe(201);
        expect(response.body.success).toBe(true);
        expect(Number(response.body.bid.amount)).toBe(25100);

        const result = await pool.query(
            "SELECT current_price FROM auctions WHERE id = $1",
            [auctionId]
        );

        expect(Number(result.rows[0].current_price)).toBe(25100);
    });

    test("rejects a bid below the minimum increment", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId,
                amount: 25050
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("prevents the seller from bidding on their own auction", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId: sellerId,
                amount: 25100
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe(
            "You cannot bid on your own auction"
        );
    });

    test("rejects bids on nonexistent auctions", async () => {
        const response = await request(app)
            .post("/api/auctions/99999/bids")
            .send({
                bidderId,
                amount: 25100
            });

        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Auction not found");
    });

    test("rejects malformed auction IDs", async () => {
        const response = await request(app)
            .post("/api/auctions/abc/bids")
            .send({
                bidderId,
                amount: 25100
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Invalid bid details");
    });

    test("rejects bids on expired auctions", async () => {
        await pool.query(
            `UPDATE auctions
             SET end_time = NOW() - INTERVAL '1 minute'
             WHERE id = $1`,
            [auctionId]
        );

        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId,
                amount: 25100
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Auction has ended");
    });

    test("does not accept two simultaneous bids at the same amount", async () => {
        const secondBidder = await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3) RETURNING id`,
            ["Second Bidder", "second@test.com", "test-password"]
        );

        const secondBidderId = secondBidder.rows[0].id;

        const bidRequests = [
            request(app)
                .post(`/api/auctions/${auctionId}/bids`)
                .send({ bidderId, amount: 25100 }),

            request(app)
                .post(`/api/auctions/${auctionId}/bids`)
                .send({ bidderId: secondBidderId, amount: 25100 })
        ];

        const responses = await Promise.all(bidRequests);

        const successfulBids = responses.filter(
            response => response.status === 201
        );

        const rejectedBids = responses.filter(
            response => response.status === 400
        );

        expect(successfulBids).toHaveLength(1);
        expect(rejectedBids).toHaveLength(1);

        const result = await pool.query(
            `SELECT current_price FROM auctions WHERE id = $1`,
            [auctionId]
        );

        expect(Number(result.rows[0].current_price)).toBe(25100);

        const bids = await pool.query(
            "SELECT * FROM bids WHERE auction_id = $1",
            [auctionId]
        );

        expect(bids.rows).toHaveLength(1);
    });

    test("rejects bids from nonexistent bidders", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId: 99999,
                amount: 25100
            });

        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Bidder not found");
    });

    test("rejects malformed bidder IDs", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId: "abc",
                amount: 25100
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Invalid bid details");
    });

    test.each([
        0,
        -100,
        null,
        "25100"
    ])("rejects invalid bid amount: %p", async (amount) => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId,
                amount
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Invalid bid details");
    });

    test("rejected bids do not change the auction current price", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId,
                amount: 20000
            });

        expect(response.status).toBe(400);

        const result = await pool.query(
            "SELECT current_price FROM auctions WHERE id = $1",
            [auctionId]
        );

        expect(Number(result.rows[0].current_price)).toBe(25000);

        const bids = await pool.query(
            "SELECT * FROM bids WHERE auction_id = $1",
            [auctionId]
        );

        expect(bids.rows).toHaveLength(0);
    });

    test("rejects bids before an auction starts", async () => {
        await pool.query(
            `UPDATE auctions
             SET start_time = NOW() + INTERVAL '1 hour',
                 end_time = NOW() + INTERVAL '2 hours'
             WHERE id = $1`,
            [auctionId]
        );

        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                bidderId,
                amount: 25100
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe(
            "Auction has not started yet"
        );
    });
});

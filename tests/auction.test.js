const jwt = require("jsonwebtoken");
require("dotenv").config();

const request = require("supertest");
const app = require("../dist/app.js").default;
const pool = require("../dist/config/db.js").default;
const { generateToken } = require("../dist/utils/jwt.js");
const { bidLimiter } = require("../dist/middleware/rateLimit.middleware.js");
const { ipKeyGenerator } = require("express-rate-limit");

let sellerId;
let bidderId;
let auctionId;

let sellerToken;
let bidderToken;

const resetBidLimiter = () => {
    const testIp = "::ffff:127.0.0.1";
    bidLimiter.resetKey(ipKeyGenerator(testIp));
};

describe("Auction API", () => {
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
        resetBidLimiter();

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

        sellerToken = generateToken(sellerId);
        bidderToken = generateToken(bidderId);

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

    afterEach(() => {
        resetBidLimiter();
    });

    afterAll(async () => {
        await pool.end();
    });

    // -----------------------------------------
    // AUCTION CREATION
    // -----------------------------------------

    test("creates an auction successfully", async () => {
        const startTime = new Date(Date.now() + 60_000).toISOString();
        const endTime = new Date(Date.now() + 3_600_000).toISOString();

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${sellerToken}`)
            .send({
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
            .set("Authorization", `Bearer ${sellerToken}`)
            .send({
                title: "",
                startingPrice: -100,
                startTime: "invalid-date",
                endTime: "invalid-date"
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("rejects auction creation with an empty request body", async () => {
        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${sellerToken}`)
            .send({});

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("rejects auction creation with a non-object request body", async () => {
        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${sellerToken}`)
            .send(null);

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("rejects auction creation without authentication", async () => {
        const response = await request(app)
            .post("/api/auctions")
            .send({
                title: "Unauthorized Auction",
                startingPrice: 1000,
                startTime: new Date(Date.now() + 60_000).toISOString(),
                endTime: new Date(Date.now() + 3_600_000).toISOString()
            });

        expect(response.status).toBe(401);
    });

    test("uses authenticated user as auction seller instead of body sellerId", async () => {
        const startTime = new Date(Date.now() + 60_000).toISOString();
        const endTime = new Date(Date.now() + 3_600_000).toISOString();

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${sellerToken}`)
            .send({
                sellerId: bidderId,
                title: "Identity Security Test",
                startingPrice: 5000,
                startTime,
                endTime
            });

        expect(response.status).toBe(201);

        const result = await pool.query(
            "SELECT seller_id FROM auctions WHERE title = $1",
            ["Identity Security Test"]
        );

        expect(result.rows[0].seller_id).toBe(sellerId);
    });

    test("fetches the list of auctions", async () => {
        const startTime = new Date(Date.now() + 60_000).toISOString();
        const endTime = new Date(Date.now() + 3_600_000).toISOString();

        await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${sellerToken}`)
            .send({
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
            .set("Authorization", `Bearer ${sellerToken}`)
            .send({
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

    test.each(["abc", "-1", "1.5"])(
        "rejects invalid auction ID in GET /api/auctions/%s",
        async (invalidId) => {
            const response = await request(app)
                .get(`/api/auctions/${invalidId}`);

            expect(response.status).toBe(400);
            expect(response.body.success).toBe(false);
            expect(response.body.message).toBe("Invalid auction ID");
        }
    );

    test.each(["abc", "-1", "1.5"])(
        "rejects invalid auction ID when fetching bids: %s",
        async (invalidId) => {
            const response = await request(app)
                .get(`/api/auctions/${invalidId}/bids`);

            expect(response.status).toBe(400);
            expect(response.body.success).toBe(false);
            expect(response.body.message).toBe("Invalid auction ID");
        }
    );

    // -----------------------------------------
    // JWT AUTHENTICATION EDGE CASES
    // -----------------------------------------

    test("rejects an expired JWT token", async () => {
        const expiredToken = jwt.sign(
            { userId: sellerId },
            process.env.JWT_SECRET,
            { expiresIn: "-1s" }
        );

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${expiredToken}`)
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid or expired authentication token"
        );
    });

    test("rejects a malformed JWT token", async () => {
        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", "Bearer invalid.token")
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid or expired authentication token"
        );
    });

    test("rejects a tampered JWT token", async () => {
        const validToken = generateToken(sellerId);
        const parts = validToken.split(".");

        const modifiedSignature =
            (parts[2][0] === "a" ? "b" : "a") + parts[2].slice(1);

        const tamperedToken = `${parts[0]}.${parts[1]}.${modifiedSignature}`;

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${tamperedToken}`)
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid or expired authentication token"
        );
    });

    test("rejects a token signed with an incorrect secret", async () => {
        const invalidToken = jwt.sign(
            { userId: sellerId },
            "incorrect-secret"
        );

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${invalidToken}`)
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid or expired authentication token"
        );
    });

    test("rejects a JWT containing a string userId", async () => {
        const invalidToken = jwt.sign(
            { userId: String(sellerId) },
            process.env.JWT_SECRET
        );

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${invalidToken}`)
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid authentication token"
        );
    });

    test("rejects a JWT containing a zero userId", async () => {
        const invalidToken = jwt.sign(
            { userId: 0 },
            process.env.JWT_SECRET
        );

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${invalidToken}`)
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid authentication token"
        );
    });

    test("rejects a JWT containing an unsafe integer userId", async () => {
        const invalidToken = jwt.sign(
            { userId: Number.MAX_SAFE_INTEGER + 1 },
            process.env.JWT_SECRET
        );

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${invalidToken}`)
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid authentication token"
        );
    });

    test("rejects a JWT with a string payload", async () => {
        const invalidToken = jwt.sign(
            "invalid-payload",
            process.env.JWT_SECRET
        );

        const response = await request(app)
            .post("/api/auctions")
            .set("Authorization", `Bearer ${invalidToken}`)
            .send({});

        expect(response.status).toBe(401);
        expect(response.body.message).toBe(
            "Invalid authentication token"
        );
    });

    // -----------------------------------------
    // USER AUTHORIZATION
    // -----------------------------------------

    test("fetches the authenticated user's profile", async () => {
        const response = await request(app)
            .get("/api/users/me")
            .set("Authorization", `Bearer ${sellerToken}`);

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);

        expect(response.body.user.id).toBe(sellerId);
        expect(response.body.user.username).toBe("Test Seller");
        expect(response.body.user.email).toBe("seller@test.com");
    });

    test("does not expose the user's password", async () => {
        const response = await request(app)
            .get("/api/users/me")
            .set("Authorization", `Bearer ${sellerToken}`);

        expect(response.status).toBe(200);
        expect(response.body.user).not.toHaveProperty("password");
    });

    test("does not allow users to retrieve another user's profile through query parameters", async () => {
        const response = await request(app)
            .get(`/api/users/me?userId=${sellerId}`)
            .set("Authorization", `Bearer ${bidderToken}`);

        expect(response.status).toBe(200);
        expect(response.body.user.id).toBe(bidderId);
        expect(response.body.user.id).not.toBe(sellerId);
    });

    test("rejects access to the current user profile without authentication", async () => {
        const response = await request(app)
            .get("/api/users/me");

        expect(response.status).toBe(401);
    });

    test("returns 404 when the authenticated user no longer exists", async () => {
        const nonexistentUserToken = generateToken(99999);

        const response = await request(app)
            .get("/api/users/me")
            .set("Authorization", `Bearer ${nonexistentUserToken}`);

        expect(response.status).toBe(404);
        expect(response.body.message).toBe("User not found");
    });

    // -----------------------------------------
    // BIDDING
    // -----------------------------------------

    test("accepts a valid bid", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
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

    test("rejects bidding without authentication", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .send({
                amount: 25100
            });

        expect(response.status).toBe(401);
    });

    test("rejects a bid below the minimum increment", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
                amount: 25050
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("rejects a bid with an empty request body", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({});

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe("Invalid bid details");
    });

    test("rejects a bid with a non-object request body", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${bidderToken}`)
            .send(null);

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe("Invalid bid details");
    });

    test.each(["abc", "-1", "1.5"])(
        "rejects malformed auction ID when placing a bid: %s",
        async (invalidId) => {
            const response = await request(app)
                .post(`/api/auctions/${invalidId}/bids`)
                .set("Authorization", `Bearer ${bidderToken}`)
                .send({ amount: 25100 });

            expect(response.status).toBe(400);
            expect(response.body.success).toBe(false);
            expect(response.body.message).toBe("Invalid bid details");
        }
    );

    test("prevents the seller from bidding on their own auction", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${sellerToken}`)
            .send({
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
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
                amount: 25100
            });

        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Auction not found");
    });

    test("rejects malformed auction IDs", async () => {
        const response = await request(app)
            .post("/api/auctions/abc/bids")
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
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
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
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
        const secondBidderToken = generateToken(secondBidderId);

        const bidRequests = [
            request(app)
                .post(`/api/auctions/${auctionId}/bids`)
                .set("Authorization", `Bearer ${bidderToken}`)
                .send({ amount: 25100 }),

            request(app)
                .post(`/api/auctions/${auctionId}/bids`)
                .set("Authorization", `Bearer ${secondBidderToken}`)
                .send({ amount: 25100 })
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
            "SELECT current_price FROM auctions WHERE id = $1",
            [auctionId]
        );

        expect(Number(result.rows[0].current_price)).toBe(25100);

        const bids = await pool.query(
            "SELECT * FROM bids WHERE auction_id = $1",
            [auctionId]
        );

        expect(bids.rows).toHaveLength(1);
    });

    test("handles two simultaneous bids with different valid amounts", async () => {
        const secondBidder = await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3) RETURNING id`,
            [
                "Second Concurrent Bidder",
                "second-concurrent@test.com",
                "test-password"
            ]
        );

        const secondBidderToken = generateToken(
            secondBidder.rows[0].id
        );

        const bidRequests = [
            request(app)
                .post(`/api/auctions/${auctionId}/bids`)
                .set("Authorization", `Bearer ${bidderToken}`)
                .send({ amount: 25100 }),

            request(app)
                .post(`/api/auctions/${auctionId}/bids`)
                .set("Authorization", `Bearer ${secondBidderToken}`)
                .send({ amount: 25200 }),
        ];

        const responses = await Promise.all(bidRequests);

        const lowerBidResponse = responses[0];
        const higherBidResponse = responses[1];

        // The higher bid must eventually be accepted.
        expect(higherBidResponse.status).toBe(201);

        // The lower bid may succeed first or be rejected
        // if the higher bid acquires the row lock first.
        expect([201, 400]).toContain(lowerBidResponse.status);

        const auction = await pool.query(
            `SELECT current_price
             FROM auctions
             WHERE id = $1`,
            [auctionId]
        );

        expect(Number(auction.rows[0].current_price)).toBe(25200);

        const bids = await pool.query(
            `SELECT amount
             FROM bids
             WHERE auction_id = $1
             ORDER BY amount ASC`,
            [auctionId]
        );

        expect(bids.rows.length).toBeGreaterThanOrEqual(1);
        expect(bids.rows.length).toBeLessThanOrEqual(2);

        expect(
            bids.rows.some(bid => Number(bid.amount) === 25200)
        ).toBe(true);
    });

    test("rejects bids from nonexistent bidders", async () => {
        const nonexistentBidderToken = generateToken(99999);

        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${nonexistentBidderToken}`)
            .send({
                amount: 25100
            });

        expect(response.status).toBe(404);
        expect(response.body.message).toBe("Bidder not found");
    });

    test("ignores bidderId supplied in request body", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
                bidderId: sellerId,
                amount: 25100
            });

        expect(response.status).toBe(201);

        const result = await pool.query(
            "SELECT bidder_id FROM bids WHERE auction_id = $1",
            [auctionId]
        );

        expect(result.rows[0].bidder_id).toBe(bidderId);
    });

    test.each([
        0,
        -100,
        null,
        "25100"
    ])("rejects invalid bid amount: %p", async (amount) => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
                amount
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Invalid bid details");
    });

    test("rejected bids do not change the auction current price", async () => {
        const response = await request(app)
            .post(`/api/auctions/${auctionId}/bids`)
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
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
            .set("Authorization", `Bearer ${bidderToken}`)
            .send({
                amount: 25100
            });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe(
            "Auction has not started yet"
        );
    });
});

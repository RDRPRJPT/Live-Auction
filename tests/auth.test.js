
const request = require("supertest");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

require("dotenv").config();

const app = require("../dist/app.js").default;
const pool = require("../dist/config/db.js").default;

const {
    loginLimiter,
    registerLimiter,
} = require("../dist/middleware/rateLimit.middleware.js");

const { ipKeyGenerator } = require("express-rate-limit");

const resetAuthLimiters = () => {
    const testIp = "::ffff:127.0.0.1";
    const key = ipKeyGenerator(testIp);

    loginLimiter.resetKey(key);
    registerLimiter.resetKey(key);
};

describe("Authentication API", () => {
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
        resetAuthLimiters();

        await pool.query(
            "TRUNCATE bids, auctions, users RESTART IDENTITY CASCADE"
        );
    });

    afterEach(() => {
        resetAuthLimiters();
    });

    afterAll(async () => {
        await pool.end();
    });

    // -----------------------------------------
    // REGISTRATION
    // -----------------------------------------

    test("registers a new user successfully", async () => {
        const response = await request(app)
            .post("/api/auth/register")
            .send({
                username: "Test User",
                email: "test@example.com",
                password: "password123",
            });

        expect(response.status).toBe(201);
        expect(response.body.success).toBe(true);
        expect(response.body.message).toBe("Registration successful");

        expect(response.body.user.username).toBe("Test User");
        expect(response.body.user.email).toBe("test@example.com");
        expect(response.body.user).not.toHaveProperty("password");

        expect(typeof response.body.token).toBe("string");

        const decoded = jwt.verify(
            response.body.token,
            process.env.JWT_SECRET
        );

        expect(decoded.userId).toBe(response.body.user.id);

        const result = await pool.query(
            "SELECT * FROM users WHERE email = $1",
            ["test@example.com"]
        );

        expect(result.rows).toHaveLength(1);
    });

    test("normalizes username and email during registration", async () => {
        const response = await request(app)
            .post("/api/auth/register")
            .send({
                username: "  Test User  ",
                email: "  TEST@EXAMPLE.COM  ",
                password: "password123",
            });

        expect(response.status).toBe(201);
        expect(response.body.user.username).toBe("Test User");
        expect(response.body.user.email).toBe("test@example.com");
    });

    test("stores a hashed password instead of plaintext", async () => {
        const password = "password123";

        await request(app)
            .post("/api/auth/register")
            .send({
                username: "Hash User",
                email: "hash@example.com",
                password,
            });

        const result = await pool.query(
            "SELECT password FROM users WHERE email = $1",
            ["hash@example.com"]
        );

        expect(result.rows).toHaveLength(1);
        expect(result.rows[0].password).not.toBe(password);

        const passwordMatches = await bcrypt.compare(
            password,
            result.rows[0].password
        );

        expect(passwordMatches).toBe(true);
    });

    test("rejects duplicate email registration", async () => {
        await request(app)
            .post("/api/auth/register")
            .send({
                username: "First User",
                email: "duplicate@example.com",
                password: "password123",
            });

        const response = await request(app)
            .post("/api/auth/register")
            .send({
                username: "Second User",
                email: "duplicate@example.com",
                password: "password456",
            });

        expect(response.status).toBe(409);
        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe("Email is already registered");
    });

    test.each([
        ["ab", "test@example.com", "password123"],
        ["Valid User", "invalid-email", "password123"],
        ["Valid User", "test@example.com", "short"],
        ["Valid User", "test@example.com", "x".repeat(73)],
    ])(
        "rejects invalid registration details",
        async (username, email, password) => {
            const response = await request(app)
                .post("/api/auth/register")
                .send({ username, email, password });

            expect(response.status).toBe(400);
            expect(response.body.success).toBe(false);
        }
    );

    test("rejects registration with missing fields", async () => {
        const response = await request(app)
            .post("/api/auth/register")
            .send({
                username: "Test User",
                email: "test@example.com",
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    // -----------------------------------------
    // LOGIN
    // -----------------------------------------

    test("logs in an existing user successfully", async () => {
        const password = "password123";
        const hashedPassword = await bcrypt.hash(password, 12);

        await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3)`,
            ["Login User", "login@example.com", hashedPassword]
        );

        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "login@example.com",
                password,
            });

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.message).toBe("Login successful");

        expect(response.body.user.username).toBe("Login User");
        expect(response.body.user.email).toBe("login@example.com");
        expect(response.body.user).not.toHaveProperty("password");

        expect(typeof response.body.token).toBe("string");

        const decoded = jwt.verify(
            response.body.token,
            process.env.JWT_SECRET
        );

        expect(decoded.userId).toBe(response.body.user.id);
    });

    test("allows login with differently cased email", async () => {
        const password = "password123";
        const hashedPassword = await bcrypt.hash(password, 12);

        await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3)`,
            ["Login User", "login@example.com", hashedPassword]
        );

        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "  LOGIN@EXAMPLE.COM  ",
                password,
            });

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
    });

    test("rejects login with an incorrect password", async () => {
        const hashedPassword = await bcrypt.hash("password123", 12);

        await pool.query(
            `INSERT INTO users (username, email, password)
             VALUES ($1, $2, $3)`,
            ["Login User", "login@example.com", hashedPassword]
        );

        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "login@example.com",
                password: "wrongpassword",
            });

        expect(response.status).toBe(401);
        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe("Invalid email or password");
    });

    test("rejects login for a nonexistent account", async () => {
        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "missing@example.com",
                password: "password123",
            });

        expect(response.status).toBe(401);
        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe("Invalid email or password");
    });

    test("rejects login with invalid email format", async () => {
        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "invalid-email",
                password: "password123",
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("rejects login with a password exceeding 72 bytes", async () => {
        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "login@example.com",
                password: "x".repeat(73),
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });

    test("rejects login with missing credentials", async () => {
        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "login@example.com",
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });
});

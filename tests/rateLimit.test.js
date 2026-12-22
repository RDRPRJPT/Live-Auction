const express = require("express");
const request = require("supertest");

const {
    loginLimiter,
    registerLimiter,
    bidLimiter,
} = require("../dist/middleware/rateLimit.middleware.js");

describe("API Rate Limiting", () => {
    let app;

    beforeEach(() => {
        app = express();

        app.post("/login", loginLimiter, (_req, res) => {
            res.status(200).json({ success: true });
        });

        app.post("/register", registerLimiter, (_req, res) => {
            res.status(200).json({ success: true });
        });

        app.post("/bid", bidLimiter, (_req, res) => {
            res.status(200).json({ success: true });
        });
    });

    test("blocks login requests after 5 attempts", async () => {
        for (let i = 0; i < 5; i++) {
            await request(app).post("/login");
        }

        const response = await request(app).post("/login");

        expect(response.status).toBe(429);
        expect(response.body.success).toBe(false);
    });

    test("blocks registration requests after 5 attempts", async () => {
        for (let i = 0; i < 5; i++) {
            await request(app).post("/register");
        }

        const response = await request(app).post("/register");

        expect(response.status).toBe(429);
        expect(response.body.success).toBe(false);
    });

    test("blocks bid requests after 20 attempts", async () => {
        for (let i = 0; i < 20; i++) {
            await request(app).post("/bid");
        }

        const response = await request(app).post("/bid");

        expect(response.status).toBe(429);
        expect(response.body.success).toBe(false);
    });
});
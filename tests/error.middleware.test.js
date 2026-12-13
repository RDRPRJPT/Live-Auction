
const express = require("express");
const request = require("supertest");
const errorHandler = require("../dist/middleware/error.middleware.js").default;

describe("Centralized Error Middleware", () => {
    let app;

    beforeEach(() => {
        app = express();

        app.use(express.json());

        // Test endpoint that deliberately throws an error.
        app.get("/test-error", (req, res, next) => {
            next(new Error("Sensitive database information"));
        });

        // Unknown route handler.
        app.use((req, res, next) => {
            const error = new Error("Route not found");
            error.statusCode = 404;
            next(error);
        });

        app.use(errorHandler);
    });

    test("returns 404 for an unknown route", async () => {
        const response = await request(app).get("/unknown-route");

        expect(response.status).toBe(404);
        expect(response.body).toEqual({
            success: false,
            message: "Route not found",
        });
    });

    test("returns 400 for malformed JSON", async () => {
        const response = await request(app)
            .post("/test-json")
            .set("Content-Type", "application/json")
            .send('{"name":');

        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            success: false,
            message: "Invalid JSON in request body.",
        });
    });

    test("returns safe 500 response for unexpected errors", async () => {
        const response = await request(app).get("/test-error");

        expect(response.status).toBe(500);
        expect(response.body).toEqual({
            success: false,
            message: "Internal server error.",
        });

        expect(response.body.message).not.toContain(
            "Sensitive database information"
        );
    });
});

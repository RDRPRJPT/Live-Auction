
const express = require("express");
const request = require("supertest");

const {
    uploadAuctionImage,
} = require("../dist/middleware/upload.middleware.js");

const errorHandler = require("../dist/middleware/error.middleware.js").default;

const app = express();

app.post("/upload", uploadAuctionImage, (_req, res) => {
    res.status(200).json({
        success: true,
        message: "Upload accepted",
    });
});

app.use(errorHandler);

describe("Auction Image Upload Middleware", () => {
    // PNG file signature
    const validPng = Buffer.from([
        0x89, 0x50, 0x4e, 0x47,
        0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    test("accepts a genuine PNG image", async () => {
        const response = await request(app)
            .post("/upload")
            .attach("image", validPng, {
                filename: "image.png",
                contentType: "image/png",
            });

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
    });

    test("rejects a file with an invalid image signature", async () => {
        const fakeImage = Buffer.from("This is not an image");

        const response = await request(app)
            .post("/upload")
            .attach("image", fakeImage, {
                filename: "fake.png",
                contentType: "image/png",
            });

        expect(response.status).toBe(400);
    });

    test("rejects a file whose actual type differs from its MIME type", async () => {
        const response = await request(app)
            .post("/upload")
            .attach("image", validPng, {
                filename: "image.jpg",
                contentType: "image/jpeg",
            });

        expect(response.status).toBe(400);
    });

    test("rejects unsupported file formats", async () => {
        const response = await request(app)
            .post("/upload")
            .attach("image", Buffer.from("GIF89a"), {
                filename: "image.gif",
                contentType: "image/gif",
            });

        expect(response.status).toBe(400);
    });

    test("rejects files larger than 5 MB", async () => {
        const largeFile = Buffer.alloc(5 * 1024 * 1024 + 1);

        const response = await request(app)
            .post("/upload")
            .attach("image", largeFile, {
                filename: "large.png",
                contentType: "image/png",
            });

        expect(response.status).toBe(413);
    });
});

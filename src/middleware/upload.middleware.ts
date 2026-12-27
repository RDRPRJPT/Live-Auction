
import multer from "multer";
import type { RequestHandler } from "express";

const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
];

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
    },

    fileFilter: (_req, file, callback) => {
        if (!allowedTypes.includes(file.mimetype)) {
            const error = Object.assign(
                new Error("Only JPEG, PNG and WebP images are allowed"),
                { statusCode: 400 }
            );

            callback(error);
            return;
        }

        callback(null, true);
    },
});

const multerUpload = upload.single("image");

const detectImageMime = (buffer: Buffer): string | null => {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(
            Buffer.from([
                0x89, 0x50, 0x4e, 0x47,
                0x0d, 0x0a, 0x1a, 0x0a,
            ])
        )
    ) {
        return "image/png";
    }

    // JPEG: FF D8 FF
    if (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
    ) {
        return "image/jpeg";
    }

    // WebP: RIFF....WEBP
    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return "image/webp";
    }

    return null;
};

export const uploadAuctionImage: RequestHandler = (
    req,
    res,
    next
) => {
    multerUpload(req, res, (error) => {
        if (error) {
            next(error);
            return;
        }

        if (!req.file) {
            next();
            return;
        }

        const detectedMime = detectImageMime(req.file.buffer);

        if (
            !detectedMime ||
            detectedMime !== req.file.mimetype
        ) {
            res.status(400).json({
                success: false,
                message:
                    "Invalid image file. Only genuine JPEG, PNG and WebP images are allowed.",
            });
            return;
        }

        next();
    });
};


import type { ErrorRequestHandler } from "express";
import multer from "multer";

interface HttpError extends Error {
    statusCode?: number;
    status?: number;
}

const errorHandler: ErrorRequestHandler = (err: HttpError, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    // Handle malformed JSON.
    if (err instanceof SyntaxError && "body" in err) {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON in request body.",
        });
    }

    // Handle Multer upload errors.
    if (err instanceof multer.MulterError) {
        const isFileTooLarge = err.code === "LIMIT_FILE_SIZE";

        const statusCode = isFileTooLarge ? 413 : 400;

        const message = isFileTooLarge
            ? "Image must not exceed 5 MB."
            : "Invalid file upload. Please check the uploaded file.";

        return res.status(statusCode).json({
            success: false,
            message,
        });
    }

    // Handle other errors with an explicit HTTP status.
    const statusCode = err.statusCode ?? err.status ?? 500;

    const safeStatusCode =
        Number.isInteger(statusCode) &&
        statusCode >= 400 &&
        statusCode <= 599
            ? statusCode
            : 500;

    const message =
        safeStatusCode === 500
            ? "Internal server error."
            : err.message || "Something went wrong.";

    if (safeStatusCode === 500) {
        console.error("Internal Server Error:", err);
    }

    return res.status(safeStatusCode).json({
        success: false,
        message,
    });
};

export default errorHandler;

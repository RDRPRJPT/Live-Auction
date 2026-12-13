
import type { ErrorRequestHandler } from "express";

interface HttpError extends Error {
  statusCode?: number;
  status?: number;
}

const errorHandler: ErrorRequestHandler = (err: HttpError, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  // Handle malformed JSON from express.json().
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      success: false,
      message: "Invalid JSON in request body.",
    });
    return;
  }

  const statusCode = err.statusCode ?? err.status ?? 500;

  const safeStatusCode =
    Number.isInteger(statusCode) && statusCode >= 400 && statusCode <= 599
      ? statusCode
      : 500;

  const message =
    safeStatusCode === 500
      ? "Internal server error."
      : err.message || "Something went wrong.";

  if (safeStatusCode === 500) {
    console.error("Internal Server Error:", err);
  }

  res.status(safeStatusCode).json({
    success: false,
    message,
  });
};

export default errorHandler;

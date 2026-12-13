
import express from "express";
import healthRoutes from "./routes/health.routes.js";
import auctionRoutes from "./routes/auction.routes.js";
import authRoutes from "./routes/auth.routes.js";
import usersRoutes from "./routes/users.routes.js";
import errorHandler from "./middleware/error.middleware.js";

const app = express();

app.use(express.json());

app.use("/api/health", healthRoutes);
app.use("/api/auctions", auctionRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);

// Handle unknown routes.
app.use((req, res, next) => {
  const error = new Error(
    `Route not found: ${req.method} ${req.originalUrl}`
  ) as Error & { statusCode: number };

  error.statusCode = 404;
  next(error);
});

// Centralized error handler must always be last.
app.use(errorHandler);

export default app;

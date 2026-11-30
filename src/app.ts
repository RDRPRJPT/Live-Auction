import express from "express";
import healthRoutes from "./routes/health.routes.js";
import auctionRoutes from "./routes/auction.routes.js";

const app = express();

app.use(express.json());

app.use("/api/health", healthRoutes);
app.use("/api/auctions", auctionRoutes);

export default app;

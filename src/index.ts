
import "dotenv/config";
import { createServer } from "node:http";
import { Server } from "socket.io";

import app from "./app.js";
import pool from "./config/db.js";
import corsOptions from "./config/cors.js";
import {
    startAuctionScheduler,
    stopAuctionScheduler,
} from "./services/auction.scheduler.js";

const PORT = Number(process.env.PORT || 5000);
const MAX_AUCTION_ROOMS_PER_SOCKET = 10;

const httpServer = createServer(app);

const io = new Server(httpServer, {
    cors: corsOptions,
});

app.set("io", io);

io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    socket.on("joinAuction", async (auctionId: unknown) => {
        try {
            if (
                typeof auctionId !== "number" ||
                !Number.isSafeInteger(auctionId) ||
                auctionId <= 0
            ) {
                return;
            }

            const room = `auction:${auctionId}`;

            if (socket.rooms.has(room)) {
                return;
            }

            const auctionResult = await pool.query(
                "SELECT id FROM auctions WHERE id = $1",
                [auctionId]
            );

            if (auctionResult.rows.length === 0) {
                return;
            }

            const auctionRoomCount = [...socket.rooms].filter(
                (roomName) => roomName.startsWith("auction:")
            ).length;

            if (
                auctionRoomCount >= MAX_AUCTION_ROOMS_PER_SOCKET
            ) {
                return;
            }

            await socket.join(room);

            console.log(`${socket.id} joined ${room}`);
        } catch (error) {
            console.error("Failed to join auction room:", error);
        }
    });

    socket.on("leaveAuction", async (auctionId: unknown) => {
        if (
            typeof auctionId !== "number" ||
            !Number.isSafeInteger(auctionId) ||
            auctionId <= 0
        ) {
            return;
        }

        const room = `auction:${auctionId}`;

        await socket.leave(room);

        console.log(`${socket.id} left ${room}`);
    });

    socket.on("disconnect", () => {
        console.log(`Socket disconnected: ${socket.id}`);
    });
});

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
    if (isShuttingDown) {
        return;
    }

    isShuttingDown = true;

    console.log(`${signal} received. Starting graceful shutdown...`);

    try {
        await stopAuctionScheduler();

        await new Promise<void>((resolve, reject) => {
            io.close((error) => {
                if (error) {
                    reject(error);
                    return;
                }

                resolve();
            });
        });

        await pool.end();

        console.log("Graceful shutdown completed.");
        process.exitCode = 0;
    } catch (error) {
        console.error("Graceful shutdown failed:", error);
        process.exitCode = 1;
    }
}

process.on("SIGINT", () => {
    void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
});

async function startServer(): Promise<void> {
    try {
        await pool.query("SELECT NOW()");

        console.log("PostgreSQL connected successfully!");

        startAuctionScheduler(io);

        httpServer.on("error", (error) => {
            console.error("HTTP server error:", error);
        });

        await new Promise<void>((resolve, reject) => {
            const onError = (error: Error) => {
                reject(error);
            };

            httpServer.once("error", onError);

            httpServer.listen(PORT, () => {
                httpServer.off("error", onError);
                resolve();
            });
        });

        console.log(`Live Auction API running on port ${PORT}`);
    } catch (error) {
        console.error("Server startup failed:", error);

        await stopAuctionScheduler();

        try {
            await pool.end();
        } catch (shutdownError) {
            console.error(
                "Database pool cleanup failed:",
                shutdownError
            );
        }

        process.exitCode = 1;
    }
}

void startServer();

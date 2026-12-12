import { createServer } from "node:http";
import { Server } from "socket.io";
import { startAuctionScheduler } from "./services/auction.scheduler.js";
import app from "./app.js";
import pool from "./config/db.js";

const PORT = 5000;

const httpServer = createServer(app);

const io = new Server(httpServer, {
    cors: {
        origin: "http://localhost:5173",
        methods: ["GET", "POST"],
    },
});

app.set("io", io);

io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    socket.on("joinAuction", (auctionId: number) => {
        if (!Number.isSafeInteger(auctionId) || auctionId <= 0) {
            return;
        }

        const room = `auction:${auctionId}`;

        socket.join(room);

        console.log(`${socket.id} joined ${room}`);
    });

    socket.on("leaveAuction", (auctionId: number) => {
        if (!Number.isSafeInteger(auctionId) || auctionId <= 0) {
            return;
        }

        const room = `auction:${auctionId}`;

        socket.leave(room);

        console.log(`${socket.id} left ${room}`);
    });

    socket.on("disconnect", () => {
        console.log(`Socket disconnected: ${socket.id}`);
    });
});

async function startServer() {
    try {
        await pool.query("SELECT NOW()");

        console.log("PostgreSQL connected successfully!");
        startAuctionScheduler(io);
        httpServer.listen(PORT, () => {
            console.log(`Live Auction API running on port ${PORT}`);
        });
        
    } catch (error) {
        console.error("Database connection failed:", error);
        process.exit(1);
    }
}

startServer();

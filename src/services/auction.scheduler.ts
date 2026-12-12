import type { Server } from "socket.io";
import { syncAuctionStatuses } from "./auction.lifecycle.js";

const INTERVAL_MS = 5000;

let scheduler: NodeJS.Timeout | undefined;
let isRunning = false;

export function startAuctionScheduler(io: Server): void {
    if (scheduler) {
        return;
    }

    const runScheduler = async (): Promise<void> => {
        if (isRunning) {
            return;
        }

        isRunning = true;

        try {
            await syncAuctionStatuses(io);
        } catch (error) {
            console.error("Auction scheduler failed:", error);
        } finally {
            isRunning = false;
        }
    };

    // Run once immediately when the server starts.
    void runScheduler();

    // Then run every five seconds.
    scheduler = setInterval(() => {
        void runScheduler();
    }, INTERVAL_MS);

    console.log("Auction scheduler started.");
}


import type { Server } from "socket.io";
import { syncAuctionStatuses } from "./auction.lifecycle.js";

const INTERVAL_MS = 5000;

let scheduler: NodeJS.Timeout | undefined;
let activeRun: Promise<void> | undefined;
let isStopping = false;

async function runScheduler(io: Server): Promise<void> {
    if (isStopping) {
        return;
    }

    // Prevent overlapping executions.
    if (activeRun) {
        return activeRun;
    }

    const execution = (async () => {
        try {
            await syncAuctionStatuses(io);
        } catch (error) {
            console.error("Auction scheduler failed:", error);
        }
    })();

    activeRun = execution;

    try {
        await execution;
    } finally {
        if (activeRun === execution) {
            activeRun = undefined;
        }
    }
}

export function startAuctionScheduler(io: Server): void {
    if (scheduler) {
        return;
    }

    isStopping = false;

    // Run once immediately when the server starts.
    void runScheduler(io);

    // Then run every five seconds.
    scheduler = setInterval(() => {
        void runScheduler(io);
    }, INTERVAL_MS);

    console.log("Auction scheduler started.");
}

export async function stopAuctionScheduler(): Promise<void> {
    isStopping = true;

    if (scheduler) {
        clearInterval(scheduler);
        scheduler = undefined;
    }

    // Wait for an existing database operation to finish.
    if (activeRun) {
        await activeRun;
    }

    console.log("Auction scheduler stopped.");
}

require("dotenv").config();

const jwt = require("jsonwebtoken");

const AUCTION_ID = 3;
const BIDDER_ID = 2;
const BID_AMOUNT = 1100;
const TOTAL_REQUESTS = 10;

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is missing from .env");
}

const token = jwt.sign(
    { userId: BIDDER_ID },
    JWT_SECRET,
    {
        algorithm: "HS256",
        expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    }
);

async function sendBid(requestNumber) {
    try {
        const response = await fetch(
            `http://localhost:5000/api/auctions/${AUCTION_ID}/bids`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    amount: BID_AMOUNT,
                }),
            }
        );

        const result = await response.json();

        return {
            request: requestNumber,
            status: response.status,
            message: result.message,
        };
    } catch (error) {
        return {
            request: requestNumber,
            status: "ERROR",
            message: error.message,
        };
    }
}

async function runConcurrentBids() {
    console.log(`Sending ${TOTAL_REQUESTS} simultaneous bids...`);

    const results = await Promise.all(
        Array.from(
            { length: TOTAL_REQUESTS },
            (_, index) => sendBid(index + 1)
        )
    );

    console.table(results);

    const successful = results.filter(
        (result) => result.status === 201
    ).length;

    const rejected = results.filter(
        (result) => result.status === 400
    ).length;

    const rateLimited = results.filter(
        (result) => result.status === 429
    ).length;

    console.log("\nConcurrency Test Summary");
    console.log("------------------------");
    console.log("Total requests:", TOTAL_REQUESTS);
    console.log("Successful bids:", successful);
    console.log("Rejected bids:", rejected);
    console.log("Rate limited:", rateLimited);

    console.log(
        successful === 1 && rejected === 9
            ? "\nPASS: Concurrent bidding handled correctly."
            : "\nCHECK: Unexpected results. Investigate before concluding."
    );
}

runConcurrentBids();
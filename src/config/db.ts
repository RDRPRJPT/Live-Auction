
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config();

const isTest = process.env.NODE_ENV === "test";
const isProduction = process.env.NODE_ENV === "production";

const database = isTest
    ? process.env.TEST_DB_NAME
    : process.env.DB_NAME;

const requiredVariables = {
    DB_HOST: process.env.DB_HOST,
    DB_USER: process.env.DB_USER,
    DB_PASSWORD: process.env.DB_PASSWORD,
    DATABASE_NAME: database,
};

for (const [key, value] of Object.entries(requiredVariables)) {
    if (!value?.trim()) {
        throw new Error(`${key} is missing from environment variables`);
    }
}

const port = Number(process.env.DB_PORT || 5432);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("DB_PORT must be a valid port number");
}

const pool = new Pool({
    host: process.env.DB_HOST,
    port,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database,

    // Enable SSL for the production Neon database.
    ssl: isProduction
        ? { rejectUnauthorized: true }
        : false,

    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
});

pool.on("error", (error) => {
    console.error("Unexpected database error:", error);
});

export default pool;

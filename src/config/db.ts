import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config();

const isTest = process.env.NODE_ENV === "test";

const database = isTest
    ? process.env.TEST_DB_NAME
    : process.env.DB_NAME;

if (!database) {
    throw new Error(
        isTest
            ? "TEST_DB_NAME is missing from environment variables"
            : "DB_NAME is missing from environment variables"
    );
}

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database
});

pool.on("error", (error) => {
    console.error("Unexpected database error:", error);
});

export default pool;

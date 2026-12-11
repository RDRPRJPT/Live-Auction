
import pool from "./config/db.js";

async function migrateWinner() {
  try {
    await pool.query(`
      ALTER TABLE auctions
      ADD COLUMN IF NOT EXISTS winner_id INTEGER
      REFERENCES users(id);
    `);

    console.log("Migration successful: winner_id is ready.");
  } catch (error) {
    console.error("Migration failed:", error);
  } finally {
    await pool.end();
  }
}

migrateWinner();

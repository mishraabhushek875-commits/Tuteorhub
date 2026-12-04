// src/db.js
import pg from "pg";                // pg CommonJS library hai: pehle default import,
const { Pool } = pg;                // phir uske andar se Pool nikaalo (destructuring)
import { config } from "./config.js";

// Pool = pehle se khuli hui kuch connections ka group. Har request pe naya connection
// kholna mehenga hai, isliye pool se udhaar lo aur wapas de do.
export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: 10,                          // zyada se zyada 10 connection ek saath
});

// withTransaction: "fn" ke andar jo bhi DB kaam hai, sab ya to poora ho ya kuch nahi.
// `fn` ek function hai jo `client` leta hai. Yeh higher-order function ka udaharan hai.
export async function withTransaction(fn) {
  const client = await pool.connect();   // transaction ke liye ek hi connection chahiye
  try {
    await client.query("BEGIN");
    const result = await fn(client);      // caller ka kaam, isi client se
    await client.query("COMMIT");          // sab theek to pakka karo
    return result;
  } catch (err) {
    await client.query("ROLLBACK");        // kuch bhi fail to sab undo
    throw err;                             // error ko aage bhejo, yahan dabao mat
  } finally {
    client.release();                      // success ho ya fail, connection pool ko wapas
  }
}
// src/repositories/refreshTokenRepository.js
import { pool } from "../db.js";

export const refreshTokenRepository = {
  async create({ userId, tokenHash, expiresAt }, db = pool) {
    await db.query(
      "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [userId, tokenHash, expiresAt]
    );
  },

  async findByHash(tokenHash, db = pool) {
    const { rows } = await db.query(
      "SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1",
      [tokenHash]
    );
    return rows[0] ?? null;
  },

  // Ek token band karo. `revoked_at IS NULL` ki shart se do request ek saath aayein to sirf ek jeetegi.
  // rowCount = kitni row badli. 0 matlab pehle se band tha (kisi ne pehle use kar liya).
  async revoke(id, db = pool) {
    const result = await db.query(
      "UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL",
      [id]
    );
    return result.rowCount;
  },

  // Us user ke saare chalu token band (reuse mile ya "sab jagah se logout").
  async revokeAllForUser(userId, db = pool) {
    await db.query(
      "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
      [userId]
    );
  },
};
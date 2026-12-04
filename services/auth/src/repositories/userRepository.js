// src/repositories/userRepository.js
import { pool } from "../db.js";

// password_hash isme jaan-boojhkar nahi hai: aam queries ko kabhi hash wapas na mile.
// Yeh constant humara apna hai (user ka input nahi), isliye query string me jodna safe hai.
const PUBLIC_COLUMNS = "id, tenant_id, role, name, email, is_active";

export const userRepository = {
  async create({ tenantId, role, name, email, passwordHash }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO users (tenant_id, role, name, email, password_hash)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${PUBLIC_COLUMNS}`, // backtick string me ${...} se variable jodte hain
      [tenantId, role, name, email, passwordHash]
    );
    return rows[0];
  },

  // Login ke liye hash chahiye, isliye yahan alag columns. JOIN = do tables ko jodna (users + tenants).
  async findForLogin(centerSlug, email, db = pool) {
    const { rows } = await db.query(
      `SELECT u.id, u.tenant_id, u.role, u.name, u.email, u.password_hash, u.is_active
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       WHERE t.slug = $1 AND u.email = $2`,
      [centerSlug, email]
    );
    return rows[0] ?? null; // `??` = left side null/undefined ho to right side. Row nahi mili to null
  },

  async findById(id, db = pool) {
    const { rows } = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0] ?? null;
  },
};
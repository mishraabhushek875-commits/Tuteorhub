// src/repositories/tenantRepository.js
import { pool } from "../db.js";

export const tenantRepository = {
  // `db = pool`: default parameter. Normal me pool use hoga, lekin transaction me caller apna `client` de sakta hai.
  async create({ name, slug }, db = pool) {
    // $1, $2 = parameters. Value query me jod nahi rahe, alag bhej rahe hain => SQL injection nahi.
    // RETURNING = INSERT ke turant baad nayi row wapas milti hai, alag SELECT nahi chahiye.
    const { rows } = await db.query(
      "INSERT INTO tenants (name, slug) VALUES ($1, $2) RETURNING id, name, slug",
      [name, slug]
    );
    return rows[0]; // rows ek array hai, humein ek hi row chahiye
  },
};
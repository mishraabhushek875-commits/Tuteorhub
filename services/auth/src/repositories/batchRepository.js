// src/repositories/batchRepository.js
import { pool } from "../db.js";

// Teacher ko sirf apne batch; admin ko sab (null => filter nahi). Wahi trick jo students me tha.
const VISIBLE = "tenant_id = $1 AND ($2::uuid IS NULL OR teacher_id = $2)";

export const batchRepository = {
  async create({ tenantId, teacherId, name, classLevel, subject }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO batches (tenant_id, teacher_id, name, class_level, subject)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, teacher_id, name, class_level, subject`,
      [tenantId, teacherId, name, classLevel, subject ?? null]   // subject na ho to undefined => null (DB me NULL)
    );
    return rows[0];
  },

  async findById(tenantId, id, db = pool) {
    const { rows } = await db.query(
      "SELECT id, teacher_id, name, class_level, subject FROM batches WHERE id = $1 AND tenant_id = $2",
      [id, tenantId]
    );
    return rows[0] ?? null;
  },

  async list({ tenantId, teacherId, limit, offset }, db = pool) {
    const { rows } = await db.query(
      `SELECT id, teacher_id, name, class_level, subject
       FROM batches WHERE ${VISIBLE}
       ORDER BY name, id LIMIT $3 OFFSET $4`,
      [tenantId, teacherId ?? null, limit, offset]
    );
    return rows;
  },

  async count({ tenantId, teacherId }, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total FROM batches WHERE ${VISIBLE}`,
      [tenantId, teacherId ?? null]
    );
    return rows[0].total;
  },

  // Kitne ids sach me is center ke students hain? (galat ya dusre center ke ids pakadne ke liye)
  // `id = ANY($2::uuid[])` = "id is list me kahin bhi hai". node-pg JS array ko Postgres array bana deta hai.
  async countStudentsInTenant(tenantId, studentIds, db = pool) {
    const { rows } = await db.query(
      "SELECT count(*)::int AS n FROM students WHERE tenant_id = $1 AND id = ANY($2::uuid[])",
      [tenantId, studentIds]
    );
    return rows[0].n;
  },

  // Bulk insert ek hi SQL me (loop me 100 INSERT nahi). SELECT se rows banti hain, ON CONFLICT DO NOTHING se
  // jo pehle se batch me hain unhe chhod do. rowCount = kitne naye jude.
  async addStudents(batchId, tenantId, studentIds, db = pool) {
    const r = await db.query(
      `INSERT INTO batch_students (batch_id, student_id)
       SELECT $1::uuid, s.id FROM students s
       WHERE s.tenant_id = $2 AND s.id = ANY($3::uuid[])
       ON CONFLICT DO NOTHING`,
      [batchId, tenantId, studentIds]
    );
    return r.rowCount;
  },

  async listStudents(batchId, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.roll_no, u.name
       FROM batch_students bs
       JOIN students s ON s.id = bs.student_id
       JOIN users u ON u.id = s.user_id
       WHERE bs.batch_id = $1
       ORDER BY u.name, s.id`,
      [batchId]
    );
    return rows;
  },
};
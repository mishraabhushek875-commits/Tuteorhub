// src/repositories/studentRepository.js
import { pool } from "../db.js";

// Teacher ko sirf apne batches ke students dikhte hain; admin ko sab.
// `$2::uuid IS NULL` ka trick: teacherId null aaye (admin) to filter lagta hi nahi, ek hi query dono ke kaam aati hai.
// `::uuid` = type cast (Postgres ko batao ki $2 uuid hai, warna NULL ka type samajh nahi aata).
const VISIBLE = `
  s.tenant_id = $1
  AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM batch_students bs
        JOIN batches b ON b.id = bs.batch_id
        WHERE bs.student_id = s.id AND b.teacher_id = $2))`;

export const studentRepository = {
  async create({ tenantId, userId, rollNo }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO students (tenant_id, user_id, roll_no) VALUES ($1, $2, $3)
       RETURNING id, tenant_id, user_id, roll_no`,
      [tenantId, userId, rollNo]
    );
    return rows[0];
  },

  // tenantId hamesha pehle parameter me: har query tenant se bandhi rahe.
  async findById(tenantId, id, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.user_id, s.roll_no, u.name, u.email
       FROM students s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.tenant_id = $2`,
      [id, tenantId]
    );
    return rows[0] ?? null;
  },

  async findByUserId(tenantId, userId, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.user_id, s.roll_no, u.name, u.email
       FROM students s JOIN users u ON u.id = s.user_id
       WHERE s.user_id = $1 AND s.tenant_id = $2`,
      [userId, tenantId]
    );
    return rows[0] ?? null;
  },

  // ORDER BY me tie-breaker (s.id) zaroori: warna same naam wale students page badalne pe idhar-udhar ho sakte hain.
  async list({ tenantId, teacherId, limit, offset }, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.roll_no, u.name, u.email
       FROM students s JOIN users u ON u.id = s.user_id
       WHERE ${VISIBLE}
       ORDER BY u.name, s.id
       LIMIT $3 OFFSET $4`,
      [tenantId, teacherId ?? null, limit, offset]
    );
    return rows;
  },

  // count(*) Postgres me bigint hota hai aur node-pg use string deta hai, isliye ::int se number banao.
  async count({ tenantId, teacherId }, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total FROM students s WHERE ${VISIBLE}`,
      [tenantId, teacherId ?? null]
    );
    return rows[0].total;
  },

  // Parent ke bachche.
  async listChildren(tenantId, parentId, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.roll_no, u.name
       FROM parent_student_link l
       JOIN students s ON s.id = l.student_id
       JOIN users u ON u.id = s.user_id
       WHERE l.parent_id = $1 AND s.tenant_id = $2
       ORDER BY u.name`,
      [parentId, tenantId]
    );
    return rows;
  },

  // rowCount > 0 => kam se kam ek row mili => true/false me badal diya.
  async isParentOf(parentId, studentId, db = pool) {
    const r = await db.query(
      "SELECT 1 FROM parent_student_link WHERE parent_id = $1 AND student_id = $2",
      [parentId, studentId]
    );
    return r.rowCount > 0;
  },

  async teachesStudent(teacherId, studentId, db = pool) {
    const r = await db.query(
      `SELECT 1 FROM batch_students bs JOIN batches b ON b.id = bs.batch_id
       WHERE bs.student_id = $1 AND b.teacher_id = $2 LIMIT 1`,
      [studentId, teacherId]
    );
    return r.rowCount > 0;
  },

  // ON CONFLICT DO NOTHING: link pehle se hai to chup-chap chhod do (idempotent).
  async linkParent(parentId, studentId, db = pool) {
    await db.query(
      "INSERT INTO parent_student_link (parent_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [parentId, studentId]
    );
  },
};
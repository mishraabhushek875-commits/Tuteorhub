// src/repositories/attendanceRepository.js
import { pool } from "../db.js";

export const attendanceRepository = {
  // Kitne diye gaye students sach me is batch me hain?
  async countBatchMembers(batchId, studentIds, db = pool) {
    const { rows } = await db.query(
      "SELECT count(*)::int AS n FROM batch_students WHERE batch_id = $1 AND student_id = ANY($2::uuid[])",
      [batchId, studentIds]
    );
    return rows[0].n;
  },

  // POORI class ek SQL me.
  // unnest($5::uuid[], $6::text[]) = do arrays ko row-row jod kar table bana deta hai:
  //   ids = [a, b], statuses = [present, absent]  =>  (a, present), (b, absent)
  // ON CONFLICT ... DO UPDATE = row pehle se hai to INSERT ki jagah UPDATE (isi se dobara submit safe hai).
  // EXCLUDED = "jo nayi row daalne wale the" uski values.
  async bulkUpsert({ tenantId, batchId, date, markedBy, studentIds, statuses }, db = pool) {
    await db.query(
      `INSERT INTO attendance (tenant_id, batch_id, student_id, att_date, status, marked_by)
       SELECT $1::uuid, $2::uuid, x.student_id, $3::date, x.status::attendance_status, $4::uuid
       FROM unnest($5::uuid[], $6::text[]) AS x(student_id, status)
       ON CONFLICT (batch_id, student_id, att_date)
       DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by, updated_at = now()`,
      [tenantId, batchId, date, markedBy, studentIds, statuses]
    );
  },

  // Us din ki poori list. LEFT JOIN: jis bachche ki attendance abhi lagi hi nahi, uski bhi row aayegi
  // (status = NULL). Normal JOIN (INNER) use karte to wo bachche list se gayab ho jaate.
  async listForBatchDate(batchId, date, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id AS student_id, u.name, s.roll_no, a.status
       FROM batch_students bs
       JOIN students s ON s.id = bs.student_id
       JOIN users u ON u.id = s.user_id
       LEFT JOIN attendance a
              ON a.batch_id = bs.batch_id AND a.student_id = bs.student_id AND a.att_date = $2::date
       WHERE bs.batch_id = $1
       ORDER BY u.name, s.id`,
      [batchId, date]
    );
    return rows;
  },

  async historyForStudent(tenantId, studentId, from, to, db = pool) {
    const { rows } = await db.query(
      `SELECT a.att_date, a.status, b.name AS batch
       FROM attendance a JOIN batches b ON b.id = a.batch_id
       WHERE a.student_id = $1 AND a.tenant_id = $2 AND a.att_date BETWEEN $3::date AND $4::date
       ORDER BY a.att_date DESC, b.name`,
      [studentId, tenantId, from, to]
    );
    return rows;
  },

  // count(*) FILTER (WHERE ...) = ek hi query me alag-alag shart wali ginti (4 query nahi).
  async summaryForStudent(tenantId, studentId, from, to, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int                                   AS total,
              count(*) FILTER (WHERE status = 'present')::int AS present,
              count(*) FILTER (WHERE status = 'absent')::int  AS absent,
              count(*) FILTER (WHERE status = 'late')::int    AS late
       FROM attendance
       WHERE student_id = $1 AND tenant_id = $2 AND att_date BETWEEN $3::date AND $4::date`,
      [studentId, tenantId, from, to]
    );
    return rows[0];
  },
};
// src/repositories/feeRepository.js
import { pool } from "../db.js";

// is_overdue: status pending ho AUR due_date aaj (India ki tareekh) se pehle ki ho.
// `now() AT TIME ZONE 'Asia/Kolkata'` = abhi India me kitne baje, `::date` se sirf tareekh.
// (CURRENT_DATE server ke timezone me hota, jo container me UTC hai, isliye India me raat ko galat aata.)
const FEE_COLUMNS = `id, title, amount_paise, due_date, status, paid_at,
  (status = 'pending' AND due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date) AS is_overdue`;

export const feeRepository = {
  async create({ tenantId, studentId, title, amountPaise, dueDate }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO fees (tenant_id, student_id, title, amount_paise, due_date)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, student_id, title, amount_paise, due_date, status`,
      [tenantId, studentId, title, amountPaise, dueDate]
    );
    return rows[0];
  },

  // `$3::fee_status IS NULL OR status = $3::fee_status` = optional filter (status na do to sab).
  async listForStudent({ tenantId, studentId, status, limit, offset }, db = pool) {
    const { rows } = await db.query(
      `SELECT ${FEE_COLUMNS} FROM fees
       WHERE tenant_id = $1 AND student_id = $2 AND ($3::fee_status IS NULL OR status = $3::fee_status)
       ORDER BY due_date DESC, id
       LIMIT $4 OFFSET $5`,
      [tenantId, studentId, status ?? null, limit, offset]
    );
    return rows;
  },

  async countForStudent({ tenantId, studentId, status }, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total FROM fees
       WHERE tenant_id = $1 AND student_id = $2 AND ($3::fee_status IS NULL OR status = $3::fee_status)`,
      [tenantId, studentId, status ?? null]
    );
    return rows[0].total;
  },

  // FOR UPDATE: yeh row ab lock hai. Dusri transaction yahi row FOR UPDATE se maange to RUKEGI, transaction khatam hone tak.
  // Isliye yeh sirf transaction ke andar (client ke saath) call karna.
  async findByIdForUpdate(tenantId, id, db = pool) {
    const { rows } = await db.query(
      "SELECT id, student_id, amount_paise, status FROM fees WHERE id = $1 AND tenant_id = $2 FOR UPDATE",
      [id, tenantId]
    );
    return rows[0] ?? null;
  },

  async markPaid(id, db = pool) {
    await db.query("UPDATE fees SET status = 'paid', paid_at = now() WHERE id = $1", [id]);
  },

  async findPaymentByKey(tenantId, key, db = pool) {
    const { rows } = await db.query(
      `SELECT id, fee_id, amount_paise, method, created_at
       FROM fee_payments WHERE tenant_id = $1 AND idempotency_key = $2`,
      [tenantId, key]
    );
    return rows[0] ?? null;
  },

  async createPayment({ tenantId, feeId, amountPaise, method, key, paidBy }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO fee_payments (tenant_id, fee_id, amount_paise, method, idempotency_key, paid_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, fee_id, amount_paise, method, created_at`,
      [tenantId, feeId, amountPaise, method, key, paidBy]
    );
    return rows[0];
  },
};
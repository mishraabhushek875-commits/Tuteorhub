// src/services/feeService.js
import { withTransaction } from "../db.js";
import { feeRepository } from "../repositories/feeRepository.js";
import { studentRepository } from "../repositories/studentRepository.js";
import { accessService } from "./accessService.js";
import { NotFoundError, ForbiddenError, ConflictError } from "../errors.js";
import { offsetOf, paged } from "../pagination.js";

export const feeService = {
  async create(auth, { studentId, title, amountPaise, dueDate }) {
    // Student isi center ka hona chahiye (dusre center ke student pe fee na lag jaye).
    const student = await studentRepository.findById(auth.tenantId, studentId);
    if (!student) throw new NotFoundError("Student not found");
    return feeRepository.create({ tenantId: auth.tenantId, studentId, title, amountPaise, dueDate });
  },

  async listForStudent(auth, studentId, { status, page, limit }) {
    await accessService.assertCanViewStudent(auth, studentId);   // object-level check
    const pg = { page, limit };
    const [rows, total] = await Promise.all([
      feeRepository.listForStudent({ tenantId: auth.tenantId, studentId, status, limit, offset: offsetOf(pg) }),
      feeRepository.countForStudent({ tenantId: auth.tenantId, studentId, status }),
    ]);
    return paged(rows, total, pg);
  },

  // Payment: poora kaam EK transaction me, fee row lock karke.
  async pay(auth, feeId, { method }, idempotencyKey) {
    return withTransaction(async (client) => {
      // 1. Fee ko lock karo (aur tenant se bandho). Koi aur isi fee pe kaam kar raha ho to yahan ruko.
      const fee = await feeRepository.findByIdForUpdate(auth.tenantId, feeId, client);
      if (!fee) throw new NotFoundError("Fee not found");

      // 2. Parent sirf apne bachche ki fee bhar sakta hai (admin kisi bhi). Object-level check.
      if (auth.role === "parent") {
        const isMyChild = await studentRepository.isParentOf(auth.userId, fee.student_id, client);
        if (!isMyChild) throw new ForbiddenError("You cannot pay this fee");
      }

      // 3. Idempotency: yahi key pehle aa chuki hai?
      const existing = await feeRepository.findPaymentByKey(auth.tenantId, idempotencyKey, client);
      if (existing) {
        if (existing.fee_id !== fee.id) throw new ConflictError("This Idempotency-Key was already used for a different fee");
        return { payment: existing, replayed: true };   // wahi request dobara: pichla result, naya kaam nahi
      }

      // 4. Fee pehle se paid? (replay wali check ke BAAD, warna replay ko galti se 409 milta.)
      if (fee.status === "paid") throw new ConflictError("This fee is already paid");

      // 5. Likho: payment ka record + fee ko paid. Dono saath ya koi nahi (transaction).
      const payment = await feeRepository.createPayment({
        tenantId: auth.tenantId,
        feeId: fee.id,
        amountPaise: fee.amount_paise,      // amount client se nahi, DB ki fee se. Client ka diya amount par kabhi bharosa nahi.
        method,
        key: idempotencyKey,
        paidBy: auth.userId,
      }, client);
      await feeRepository.markPaid(fee.id, client);
      return { payment, replayed: false };
    });
  },
};
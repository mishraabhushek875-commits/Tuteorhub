// src/services/attendanceService.js
import { attendanceRepository } from "../repositories/attendanceRepository.js";
import { accessService } from "./accessService.js";
import { BadRequestError } from "../errors.js";

// "2026-12-03" format ki aaj ki tareekh (UTC). Dhyan: UTC hai, isliye India me raat 12 se subah 5:30 tak "kal" aayega.
const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

export const attendanceService = {
  async mark(auth, batchId, { date, records }) {
    await accessService.assertCanManageBatch(auth, batchId);   // apna batch ya admin

    const studentIds = records.map((r) => r.studentId);        // .map: har item se ek field nikal ke nayi list
    if (new Set(studentIds).size !== studentIds.length) {
      throw new BadRequestError("Duplicate studentId in records");
    }
    // Saare students is batch ke hone chahiye (batch ke bahar ka student mark na ho).
    const members = await attendanceRepository.countBatchMembers(batchId, studentIds);
    if (members !== studentIds.length) {
      throw new BadRequestError("Some students are not in this batch");
    }

    // Ek hi SQL statement apne aap me atomic hai (ya sab rows, ya koi nahi), alag transaction ki zaroorat nahi.
    await attendanceRepository.bulkUpsert({
      tenantId: auth.tenantId,
      batchId,
      date,
      markedBy: auth.userId,
      studentIds,
      statuses: records.map((r) => r.status),
    });
    return { date, saved: records.length };
  },

  async listForDate(auth, batchId, date) {
    const batch = await accessService.assertCanManageBatch(auth, batchId);
    const students = await attendanceRepository.listForBatchDate(batchId, date);
    const marked = students.filter((s) => s.status !== null).length;   // .filter: shart pe khara utarne wale
    return { date, batch: batch.name, total: students.length, marked, students };
  },

  // Student/parent/teacher/admin: pehle object-level check, phir data.
  async forStudent(auth, studentId, { from, to }) {
    await accessService.assertCanViewStudent(auth, studentId);
    const toDate = to ?? isoDate(Date.now());
    const fromDate = from ?? isoDate(Date.now() - 30 * 24 * 60 * 60 * 1000);   // default: pichhle 30 din
    if (fromDate > toDate) throw new BadRequestError("'from' must not be after 'to'");   // "YYYY-MM-DD" strings seedhe compare ho jaati hain

    const [records, summary] = await Promise.all([
      attendanceRepository.historyForStudent(auth.tenantId, studentId, fromDate, toDate),
      attendanceRepository.summaryForStudent(auth.tenantId, studentId, fromDate, toDate),
    ]);
    // Percentage ki paribhasha: (present + late) / total. Late bhi aaya hua maana. Total 0 ho to null (0 se divide nahi).
    const percentage = summary.total === 0 ? null : Math.round(((summary.present + summary.late) / summary.total) * 100);
    return { from: fromDate, to: toDate, summary: { ...summary, percentage }, records };
  },
};
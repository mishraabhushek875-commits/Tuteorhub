// src/services/studentService.js
import { studentRepository } from "../repositories/studentRepository.js";
import { userRepository } from "../repositories/userRepository.js";
import { accessService } from "./accessService.js";
import { NotFoundError, BadRequestError } from "../errors.js";
import { offsetOf, paged } from "../pagination.js";

export const studentService = {
  async list(auth, pg) {
    const teacherId = auth.role === "teacher" ? auth.userId : null;   // teacher => apne students; admin => null => sab
    // Promise.all: dono query ek saath chalti hain (ek ke baad ek nahi), total samay kam. Dono alag connection leti hain.
    const [rows, total] = await Promise.all([
      studentRepository.list({ tenantId: auth.tenantId, teacherId, limit: pg.limit, offset: offsetOf(pg) }),
      studentRepository.count({ tenantId: auth.tenantId, teacherId }),
    ]);
    return paged(rows, total, pg);
  },

  get(auth, studentId) {
    return accessService.assertCanViewStudent(auth, studentId);
  },

  async getMe(auth) {
    const student = await studentRepository.findByUserId(auth.tenantId, auth.userId);
    if (!student) throw new NotFoundError("Student profile not found");
    return student;
  },

  listChildren(auth) {
    return studentRepository.listChildren(auth.tenantId, auth.userId);
  },

  async linkParent(auth, studentId, parentUserId) {
    const student = await studentRepository.findById(auth.tenantId, studentId);
    if (!student) throw new NotFoundError("Student not found");
    const parent = await userRepository.findById(parentUserId);
    // Parent isi center ka aur role "parent" hi hona chahiye (dusre center ke user ko jodne se bachav).
    if (!parent || parent.tenant_id !== auth.tenantId || parent.role !== "parent") {
      throw new BadRequestError("parentUserId is not a parent of your center");
    }
    await studentRepository.linkParent(parentUserId, studentId);
    return { linked: true };
  },
};
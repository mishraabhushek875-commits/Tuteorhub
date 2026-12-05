// src/services/accessService.js
import { studentRepository } from "../repositories/studentRepository.js";
import { batchRepository } from "../repositories/batchRepository.js";   // Step 4 me banegi
import { NotFoundError, ForbiddenError } from "../errors.js";

export const accessService = {
  // "Kya yeh user is student ko dekh sakta hai?" Haan to student ka data wapas (dobara query na karni pade).
  async assertCanViewStudent(auth, studentId) {
    // Tenant filter yahin lag gaya: dusre center ka student mile hi nahi => 404.
    const student = await studentRepository.findById(auth.tenantId, studentId);
    if (!student) throw new NotFoundError("Student not found");

    let allowed = false;
    switch (auth.role) {                       // switch: ek value ke hisaab se alag raaste
      case "admin":   allowed = true; break;    // break na likho to neeche wala case bhi chal jata hai
      case "student": allowed = student.user_id === auth.userId; break;
      case "parent":  allowed = await studentRepository.isParentOf(auth.userId, studentId); break;
      case "teacher": allowed = await studentRepository.teachesStudent(auth.userId, studentId); break;
    }
    if (!allowed) throw new ForbiddenError("You cannot access this student");
    return student;
  },

  // "Kya yeh user is batch ko chala sakta hai?" Admin: koi bhi. Teacher: sirf apna.
  async assertCanManageBatch(auth, batchId) {
    const batch = await batchRepository.findById(auth.tenantId, batchId);
    if (!batch) throw new NotFoundError("Batch not found");
    if (auth.role !== "admin" && batch.teacher_id !== auth.userId) {
      throw new ForbiddenError("This is not your batch");
    }
    return batch;
  },
};
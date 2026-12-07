// src/services/batchService.js
import { batchRepository } from "../repositories/batchRepository.js";
import { userRepository } from "../repositories/userRepository.js";
import { accessService } from "./accessService.js";
import { BadRequestError, ConflictError } from "../errors.js";
import { offsetOf, paged } from "../pagination.js";

export const batchService = {
  async create(auth, { name, classLevel, subject, teacherId }) {
    let ownerId;
    if (auth.role === "teacher") {
      ownerId = auth.userId;             // teacher apne naam se hi bana sakta hai (body ka teacherId ignore)
    } else {
      // admin: batch kis teacher ka hai, yeh batana padega, aur woh isi center ka teacher ho.
      if (!teacherId) throw new BadRequestError("teacherId is required when an admin creates a batch");
      const teacher = await userRepository.findById(teacherId);
      if (!teacher || teacher.tenant_id !== auth.tenantId || teacher.role !== "teacher") {
        throw new BadRequestError("teacherId is not a teacher of your center");
      }
      ownerId = teacherId;
    }
    try {
      return await batchRepository.create({ tenantId: auth.tenantId, teacherId: ownerId, name, classLevel, subject });
    } catch (err) {
      if (err.code === "23505") throw new ConflictError("A batch with this name already exists");
      throw err;
    }
  },

  async list(auth, pg) {
    const teacherId = auth.role === "teacher" ? auth.userId : null;
    const [rows, total] = await Promise.all([
      batchRepository.list({ tenantId: auth.tenantId, teacherId, limit: pg.limit, offset: offsetOf(pg) }),
      batchRepository.count({ tenantId: auth.tenantId, teacherId }),
    ]);
    return paged(rows, total, pg);
  },

  async addStudents(auth, batchId, studentIds) {
    await accessService.assertCanManageBatch(auth, batchId);   // apna batch ho ya admin
    const unique = [...new Set(studentIds)];                   // Set duplicate hata deta hai, `[...]` use wapas array banata hai
    const found = await batchRepository.countStudentsInTenant(auth.tenantId, unique);
    if (found !== unique.length) throw new BadRequestError("Some students were not found in your center");
    const added = await batchRepository.addStudents(batchId, auth.tenantId, unique);
    return { requested: unique.length, added, alreadyInBatch: unique.length - added };
  },

  async listStudents(auth, batchId) {
    await accessService.assertCanManageBatch(auth, batchId);
    return batchRepository.listStudents(batchId);
  },
};
// src/services/userService.js
import bcrypt from "bcryptjs";
import { withTransaction } from "../db.js";
import { ConflictError } from "../errors.js";
import { userRepository } from "../repositories/userRepository.js";
import { studentRepository } from "../repositories/studentRepository.js";

export const userService = {
  async createUser({ tenantId, role, name, email, password, rollNo }) {
    const passwordHash = await bcrypt.hash(password, 12);   // dheema kaam transaction ke bahar
    try {
      // Transaction: user ban gaya par student profile fail hui to user bhi wapas (adhoora student nahi bachega).
      return await withTransaction(async (client) => {
        const user = await userRepository.create({ tenantId, role, name, email, passwordHash }, client);
        let student = null;
        if (role === "student") {
          student = await studentRepository.create({ tenantId, userId: user.id, rollNo: rollNo ?? null }, client);
        }
        return { user, student };
      });
    } catch (err) {
      if (err.code === "23505") throw new ConflictError("Email or roll number already exists in your center");
      throw err;
    }
  },
};
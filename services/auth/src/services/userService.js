// src/services/userService.js
import bcrypt from "bcryptjs";
import { ConflictError } from "../errors.js";
import { userRepository } from "../repositories/userRepository.js";

export const userService = {
  // tenantId yahan argument hai par aayega JWT se (route me dekhna), request body se kabhi nahi.
  async createUser({ tenantId, role, name, email, password }) {
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      return await userRepository.create({ tenantId, role, name, email, passwordHash });
    } catch (err) {
      if (err.code === "23505") throw new ConflictError("This email already exists in your center");
      throw err;
    }
  },
};
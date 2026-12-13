// src/routes/userRoutes.js
import { Router } from "express";
import { z } from "zod";
import { userService } from "../services/userService.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { emailField, passwordField, nameField } from "../services/schemas.js";

const createUserSchema = z.object({
  role: z.enum(["teacher", "student", "parent"]),
  name: nameField,
  email: emailField,
  password: passwordField,
  rollNo: z.string().trim().min(1).max(20).optional(),   // sirf student ke liye kaam ka; .optional() = na do to bhi theek
});

const router = Router();
router.use(authenticate);

router.post("/", authorize("admin"), validate(createUserSchema), asyncHandler(async (req, res) => {
  const result = await userService.createUser({ ...req.body, tenantId: req.auth.tenantId });
  res.status(201).json(result);   // ab { user, student } (student sirf role student me, warna null)
}));

export default router;
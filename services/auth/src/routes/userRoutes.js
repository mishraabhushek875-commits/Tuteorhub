// src/routes/userRoutes.js
import { Router } from "express";
import { z } from "zod";
import { userService } from "../services/userService.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { emailField, passwordField, nameField } from "../services/schemas.js";

// Admin sirf yeh 3 role bana sakta hai. "admin" dobara bana ke koi privilege escalate na kare.
const createUserSchema = z.object({
  role: z.enum(["teacher", "student", "parent"]),
  name: nameField,
  email: emailField,
  password: passwordField,
});

const router = Router();
router.use(authenticate); // is router ke SAARE routes pe pehle login check

router.post("/", authorize("admin"), validate(createUserSchema), asyncHandler(async (req, res) => {
  // tenantId JWT se (req.auth). `...req.body` ke BAAD likha hai, taaki body me kuch bhi aaye, yeh hi jeete.
  const user = await userService.createUser({ ...req.body, tenantId: req.auth.tenantId });
  res.status(201).json({ user });
}));

export default router;
// src/routes/authRoutes.js
import { Router } from "express";
import { z } from "zod";
import { authService } from "../services/authService.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/authenticate.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { emailField, passwordField, slugField, nameField } from "../services/schemas.js";

const registerSchema = z.object({
  centerName: nameField,
  slug: slugField,
  name: nameField,
  email: emailField,
  password: passwordField,
});
const loginSchema = z.object({ centerSlug: slugField, email: emailField, password: z.string().min(1) });
const tokenSchema = z.object({ refreshToken: z.string().min(1) });

const router = Router(); // chhota alag "mini app", app.js me ek prefix ke neeche lagega

// router.post(path, ...middlewares, handler). Middleware upar se neeche order me chalte hain.
router.post("/register-center", validate(registerSchema), asyncHandler(async (req, res) => {
  const result = await authService.registerCenter(req.body);
  res.status(201).json(result); // 201 = Created
}));

router.post("/login", validate(loginSchema), asyncHandler(async (req, res) => {
  res.json(await authService.login(req.body));
}));

router.post("/refresh", validate(tokenSchema), asyncHandler(async (req, res) => {
  res.json(await authService.refresh(req.body.refreshToken));
}));

router.post("/logout", validate(tokenSchema), asyncHandler(async (req, res) => {
  await authService.logout(req.body.refreshToken);
  res.status(204).end(); // 204 = No Content, body nahi
}));

// Protected route: pehle authenticate, tabhi handler. Abhi sirf token ke andar ki baat dikhata hai.
router.get("/me", authenticate, (req, res) => {
  res.json({ auth: req.auth });
});

export default router; // doosri file `import authRoutes from ...` likh sake
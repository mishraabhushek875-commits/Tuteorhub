// src/routes/feeRoutes.js
import { Router } from "express";
import { z } from "zod";
import { feeService } from "../services/feeService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { BadRequestError } from "../errors.js";
import { dateField, uuidField } from "../services/schemas.js";

const createFeeSchema = z.object({
  studentId: uuidField,
  title: z.string().trim().min(2).max(100),
  amountPaise: z.number().int().positive().max(100_000_000),   // max 10 lakh rupaye, 100_000_000 = 100000000 (padhne me aasaan)
  dueDate: dateField,
});
const paySchema = z.object({ method: z.enum(["cash", "upi", "card", "bank"]) });

const router = Router();

router.post("/", authorize("admin"), validate(createFeeSchema), asyncHandler(async (req, res) => {
  res.status(201).json({ fee: await feeService.create(req.auth, req.body) });
}));

router.post("/:feeId/pay", authorize("admin", "parent"), validate(paySchema), asyncHandler(async (req, res) => {
  // Header ka naam case-insensitive hota hai; req.get("Idempotency-Key") use sahi padh leta hai.
  const key = req.get("Idempotency-Key");
  if (!key || key.length < 8 || key.length > 100) {
    throw new BadRequestError("Idempotency-Key header (8 to 100 characters) is required");
  }
  const { payment, replayed } = await feeService.pay(req.auth, req.params.feeId, req.body, key);
  if (replayed) res.set("Idempotent-Replay", "true");     // client ko batao ki yeh purana result hai
  res.status(replayed ? 200 : 201).json({ payment });      // pehli baar 201 Created, replay pe 200 OK
}));

export default router;
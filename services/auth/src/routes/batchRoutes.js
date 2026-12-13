// src/routes/batchRoutes.js
import { Router } from "express";
import { z } from "zod";
import { batchService } from "../services/batchService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { nameField, paginationQuery, uuidField } from "../services/schemas.js";

const createBatchSchema = z.object({
  name: nameField,
  classLevel: z.number().int().min(1).max(12),
  subject: z.string().trim().min(2).max(50).optional(),
  teacherId: uuidField.optional(),          // admin ke liye zaroori (service check karti hai)
});
const addStudentsSchema = z.object({
  studentIds: z.array(uuidField).min(1).max(200),   // ek request me max 200
});

const router = Router();   // authenticate app.js me mount par lagega

router.post("/", authorize("admin", "teacher"), validate(createBatchSchema), asyncHandler(async (req, res) => {
  res.status(201).json({ batch: await batchService.create(req.auth, req.body) });
}));

router.get("/", authorize("admin", "teacher"), validate(paginationQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await batchService.list(req.auth, req.valid.query));
}));

router.post("/:batchId/students", authorize("admin", "teacher"), validate(addStudentsSchema), asyncHandler(async (req, res) => {
  res.json(await batchService.addStudents(req.auth, req.params.batchId, req.body.studentIds));
}));

router.get("/:batchId/students", authorize("admin", "teacher"), asyncHandler(async (req, res) => {
  res.json({ students: await batchService.listStudents(req.auth, req.params.batchId) });
}));

export default router;
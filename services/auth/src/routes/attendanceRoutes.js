// src/routes/attendanceRoutes.js
import { Router } from "express";
import { z } from "zod";
import { attendanceService } from "../services/attendanceService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { dateField, uuidField } from "../services/schemas.js";

const markSchema = z.object({
  date: dateField,
  records: z
    .array(z.object({ studentId: uuidField, status: z.enum(["present", "absent", "late"]) }))
    .min(1)
    .max(200),
});
const dateQuery = z.object({ date: dateField });

const router = Router();   // yeh bhi "/api/v1/batches" ke neeche lagega, batchRoutes ke saath

router.post("/:batchId/attendance", authorize("admin", "teacher"), validate(markSchema), asyncHandler(async (req, res) => {
  res.json(await attendanceService.mark(req.auth, req.params.batchId, req.body));
}));

router.get("/:batchId/attendance", authorize("admin", "teacher"), validate(dateQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await attendanceService.listForDate(req.auth, req.params.batchId, req.valid.query.date));
}));

export default router;
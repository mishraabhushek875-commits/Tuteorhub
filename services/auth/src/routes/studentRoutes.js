// src/routes/studentRoutes.js
import { Router } from "express";
import { z } from "zod";
import { studentService } from "../services/studentService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { paginationQuery, uuidField, dateField } from "../services/schemas.js";
import { feeService } from "../services/feeService.js";

// studentRoutes.js ke upar imports me:
import { attendanceService } from "../services/attendanceService.js";

const attendanceQuery = z.object({ from: dateField.optional(), to: dateField.optional() });

// paginationQuery ke saath optional status filter: `.extend` = purane schema me naye fields jodna
const feesQuery = paginationQuery.extend({ status: z.enum(["pending", "paid"]).optional() });

const linkParentSchema = z.object({ parentUserId: uuidField });

const router = Router();

// ORDER MATTER KARTA HAI: "/me" aur "/my-children" pehle, warna "/:studentId" unhe bhi "id" samajh kar pakad lega.
router.get("/", authorize("admin", "teacher"), validate(paginationQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await studentService.list(req.auth, req.valid.query));
}));

// GET /students/:studentId/attendance?from=2026-11-01&to=2026-11-30
router.get("/:studentId/attendance", validate(attendanceQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await attendanceService.forStudent(req.auth, req.params.studentId, req.valid.query));
}));


// GET /students/:studentId/fees?status=pending&page=1&limit=20
router.get("/:studentId/fees", validate(feesQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await feeService.listForStudent(req.auth, req.params.studentId, req.valid.query));
}));

router.get("/me", authorize("student"), asyncHandler(async (req, res) => {
  res.json({ student: await studentService.getMe(req.auth) });
}));

router.get("/my-children", authorize("parent"), asyncHandler(async (req, res) => {
  res.json({ children: await studentService.listChildren(req.auth) });
}));

// Koi bhi role aa sakta hai, par service ke andar object-level check hota hai.
router.get("/:studentId", asyncHandler(async (req, res) => {
  res.json({ student: await studentService.get(req.auth, req.params.studentId) });
}));

router.post("/:studentId/parents", authorize("admin"), validate(linkParentSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await studentService.linkParent(req.auth, req.params.studentId, req.body.parentUserId));
}));

// (attendance aur fees ke routes yahin aayenge: Step 5 aur Step 6)

export default router;
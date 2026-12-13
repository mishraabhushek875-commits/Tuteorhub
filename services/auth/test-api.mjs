// services/auth/test-api.mjs
// Run: node --env-file=../../.env --test test-api.mjs (from services/auth)
import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./src/app.js";
import { pool } from "./src/db.js";

let server;
let baseUrl;
let dbAvailable = false;

test.before(async () => {
  server = createApp().listen(0); // 0 = random free port
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  try {
    await pool.query("SELECT 1");
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

async function api(path, { method = "GET", body, token, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, headers: res.headers, data };
}

test("GET /health returns 200 ok", async () => {
  const r = await api("/health");
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { status: "ok" });
});

test("Unknown route returns 404 NOT_FOUND", async () => {
  const r = await api("/api/v1/unknown-route");
  assert.equal(r.status, 404);
  assert.equal(r.data.error.code, "NOT_FOUND");
});

test("Protected route without token returns 401 UNAUTHORIZED", async () => {
  const r = await api("/api/v1/students");
  assert.equal(r.status, 401);
  assert.equal(r.data.error.code, "UNAUTHORIZED");
});

test("POST /api/v1/auth/login with invalid body returns 400 BAD_REQUEST", async () => {
  const r = await api("/api/v1/auth/login", {
    method: "POST",
    body: { centerSlug: "x", email: "not-an-email", password: "" },
  });
  assert.equal(r.status, 400);
  assert.equal(r.data.error.code, "BAD_REQUEST");
  assert.ok(Array.isArray(r.data.error.details));
});

test("Full E2E flow across Auth, Users, Students, Batches, Attendance, Fees", async (t) => {
  if (!dbAvailable) {
    t.skip("Postgres is not running on DATABASE_URL (start Docker Desktop & docker compose up -d)");
    return;
  }

  const unique = Date.now();
  const slug = `center-${unique}`;

  // 1. Register Center
  const reg = await api("/api/v1/auth/register-center", {
    method: "POST",
    body: {
      centerName: "Test Academy",
      slug,
      name: "Admin User",
      email: `admin-${unique}@test.com`,
      password: "Password123!",
    },
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.accessToken);
  const adminToken = reg.data.accessToken;

  // 2. /me
  const me = await api("/api/v1/auth/me", { token: adminToken });
  assert.equal(me.status, 200);
  assert.equal(me.data.auth.role, "admin");

  // 3. Create Teacher, Student, Parent
  const teacher = await api("/api/v1/users", {
    method: "POST",
    token: adminToken,
    body: { role: "teacher", name: "Teacher One", email: `t-${unique}@test.com`, password: "Password123!" },
  });
  assert.equal(teacher.status, 201);

  const student = await api("/api/v1/users", {
    method: "POST",
    token: adminToken,
    body: { role: "student", name: "Student One", email: `s-${unique}@test.com`, password: "Password123!", rollNo: "R-101" },
  });
  assert.equal(student.status, 201);
  const studentId = student.data.student.id;

  const parent = await api("/api/v1/users", {
    method: "POST",
    token: adminToken,
    body: { role: "parent", name: "Parent One", email: `p-${unique}@test.com`, password: "Password123!" },
  });
  assert.equal(parent.status, 201);

  // 4. Link Parent to Student
  const link = await api(`/api/v1/students/${studentId}/parents`, {
    method: "POST",
    token: adminToken,
    body: { parentUserId: parent.data.user.id },
  });
  assert.equal(link.status, 201);

  // 5. Create Batch & Add Student
  const batch = await api("/api/v1/batches", {
    method: "POST",
    token: adminToken,
    body: { name: `Math-${unique}`, classLevel: 10, subject: "Maths", teacherId: teacher.data.user.id },
  });
  assert.equal(batch.status, 201);
  const batchId = batch.data.batch.id;

  const addStu = await api(`/api/v1/batches/${batchId}/students`, {
    method: "POST",
    token: adminToken,
    body: { studentIds: [studentId] },
  });
  assert.equal(addStu.status, 200);
  assert.equal(addStu.data.added, 1);

  // 6. Mark Attendance
  const att = await api(`/api/v1/batches/${batchId}/attendance`, {
    method: "POST",
    token: adminToken,
    body: { date: "2026-12-13", records: [{ studentId, status: "present" }] },
  });
  assert.equal(att.status, 200);
  assert.equal(att.data.saved, 1);

  // 7. Create Fee & Pay with Idempotency-Key
  const fee = await api("/api/v1/fees", {
    method: "POST",
    token: adminToken,
    body: { studentId, title: "Dec Tuition", amountPaise: 150000, dueDate: "2026-12-20" },
  });
  assert.equal(fee.status, 201);
  const feeId = fee.data.fee.id;

  const idemKey = `pay-key-${unique}`;
  const pay1 = await api(`/api/v1/fees/${feeId}/pay`, {
    method: "POST",
    token: adminToken,
    headers: { "Idempotency-Key": idemKey },
    body: { method: "upi" },
  });
  assert.equal(pay1.status, 201);

  const pay2 = await api(`/api/v1/fees/${feeId}/pay`, {
    method: "POST",
    token: adminToken,
    headers: { "Idempotency-Key": idemKey },
    body: { method: "upi" },
  });
  assert.equal(pay2.status, 200);
  assert.equal(pay2.headers.get("idempotent-replay"), "true");
});

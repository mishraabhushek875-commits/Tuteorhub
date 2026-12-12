TutorHub Phase 2: Batches, Students, Attendance, Fees
Dec 3, 2026 · @Abhi
Phase 2 me tum batches, students, parent link, attendance (bulk upsert) aur fees (idempotent payment transaction) banaoge, saath me ownership checks, pagination aur indexing, har line commented.
1. Plan: kya banega aur kyu aise
README ban gaya (tumhe alag file me bheja hai, repo ke root me daal do). Ab Phase 2: school ka asli kaam, yaani batch, student, attendance, fees.
Do design faisle pehle samajh lo:
1.  Modular monolith, abhi microservice nahi. Phase 0 me hamne attendance, fees, academic ko alag services socha tha. Par abhi har service ko alag banane se auth, errors, db, middleware ki copy-paste ya shared package chahiye hoga, aur fees aur attendance dono ko students/batches table chahiye. Isliye abhi ek hi Express app me alag modules (routes, services, repositories me alag files). Jab Phase 6 me gateway aayega aur module ki seema pakki ho jayegi, tab alag deploy karenge. Interview me yahi kahani bolte hain: "monolith se shuru, boundaries pakki hone par split". Folder ka naam services/auth abhi waise hi rehne do.
2.  Object-level authorization. Phase 1 me sirf role dekha tha ("tum admin ho?"). Ab sawaal hai "yeh wala student tum dekh sakte ho?". Sirf role kaafi nahi, us specific record par haq bhi dekhna padta hai. Isi ki kami se asli duniya me data leak hota hai (isko IDOR ya BOLA kehte hain, interview ka favourite).
Kaun kya dekh sakta hai:
Role
Students
Batches
Attendance
Fees
admin
Poore center ke
Poore center ke, kisi ko bhi teacher bana ke
Kisi bhi batch ki, mark aur dekhna
Banana, dekhna, payment record karna
teacher
Sirf apne batches ke
Sirf apne, khud ke naam pe banana
Sirf apne batch ki mark aur dekhna
Kuch nahi
student
Sirf khud
Nahi
Apni dekhna
Apni dekhna
parent
Sirf apne bachche (link ke zariye)
Nahi
Bachche ki dekhna
Bachche ki dekhna aur pay karna
Har query me tenant_id hamesha JWT se. Dusre center ka record 404 hi dega (mile hi nahi).
Naye endpoints (sab /api/v1 ke neeche):
Method + URL
Role
Kaam
POST /users (badla hua)
admin
student banaye to uski students profile bhi ban jaye
GET /students, GET /students/:id
admin, teacher / sab (check ke saath)
List (pagination) aur ek student
GET /students/me, GET /students/my-children
student / parent
Apni profile / bachchon ki list
POST /students/:id/parents
admin
Parent ko student se jodna
POST /batches, GET /batches
admin, teacher
Batch banana / list
POST /batches/:id/students, GET /batches/:id/students
admin, teacher
Students jodna / dekhna
POST /batches/:id/attendance, GET /batches/:id/attendance?date=
admin, teacher
Poori class ki attendance (bulk)
GET /students/:id/attendance?from&to
sab (check ke saath)
Attendance aur summary
POST /fees, GET /students/:id/fees
admin / sab (check ke saath)
Fee banana / dekhna
POST /fees/:id/pay
admin, parent
Idempotent payment
Phase 1 ke code me badlav: errors.js, errorHandler.js, validate.js, schemas.js, userService.js, userRoutes.js, app.js me chhote badlav hain, baaki sab nayi files hain. Har badlav ke saath likha hai ki file replace karni hai ya sirf kuch jodna hai.
2. Step 1: Migration db/migrations/002_academic.sql
Nayi file banao db/migrations/002_academic.sql. Phase 0 ke schema me kuch sudhar kiye hain: fees ko do table me toda (fees = kitna dena hai, fee_payments = kab, kisne, kaise diya), aur UNIQUE (fee_id) last defence ke taur par lagaya.
-- db/migrations/002_academic.sql

-- Student ki profile. Login wala user alag (users), padhai wali jaankari yahan.
CREATE TABLE students (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, -- UNIQUE: ek user ki ek hi student profile
  roll_no    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, roll_no)   -- ek center me roll number ek hi baar. NULL roll_no kai ho sakte hain (NULL ek doosre se "alag" maane jaate hain)
);

-- Many-to-many: ek parent ke kai bachche, ek bachche ke 2 parents. Isliye beech ki "link" table.
CREATE TABLE parent_student_link (
  parent_id  UUID NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY (parent_id, student_id)   -- composite primary key: jodi unique, aur isi se (parent_id, ...) wali search ka index bhi ban gaya
);
-- Ulti taraf ("is bachche ke parents") ki search ke liye alag index, kyunki PK ka index pehle parent_id se shuru hota hai.
CREATE INDEX idx_psl_student ON parent_student_link (student_id);

CREATE TABLE batches (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  teacher_id  UUID NOT NULL REFERENCES users(id),   -- ON DELETE nahi likha = default RESTRICT: batch wale teacher ko delete nahi kar sakte
  name        TEXT NOT NULL,                        -- "10-A Maths"
  class_level SMALLINT NOT NULL CHECK (class_level BETWEEN 1 AND 12),  -- CHECK = apna rule, DB khud rokega
  subject     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);
-- "Is teacher ke batches" ki query tez: tenant_id pehle (har query me filter), phir teacher_id.
CREATE INDEX idx_batches_tenant_teacher ON batches (tenant_id, teacher_id);

CREATE TABLE batch_students (
  batch_id   UUID NOT NULL REFERENCES batches(id)  ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY (batch_id, student_id)
);
CREATE INDEX idx_batch_students_student ON batch_students (student_id);   -- "yeh bachcha kin batches me hai"

-- ENUM: sirf teen values. Galat value DB hi rok dega.
CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'late');

CREATE TABLE attendance (
  id         BIGSERIAL PRIMARY KEY,                -- BIGSERIAL = auto-increment bada integer (yahan crore rows ho sakti hain)
  tenant_id  UUID NOT NULL,
  batch_id   UUID NOT NULL REFERENCES batches(id)  ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  att_date   DATE NOT NULL,                        -- DATE = sirf tareekh (time nahi)
  status     attendance_status NOT NULL,
  marked_by  UUID NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (batch_id, student_id, att_date)          -- ek bachche ki ek din ki ek hi row => upsert possible
);
-- Batch ke din ki list: WHERE tenant_id AND batch_id AND att_date
CREATE INDEX idx_attendance_batch_date   ON attendance (tenant_id, batch_id, att_date);
-- Bachche ki attendance history: WHERE student_id AND att_date BETWEEN ...
CREATE INDEX idx_attendance_student_date ON attendance (student_id, att_date);

-- Fee ka status. "overdue" ko store nahi karte, kyunki woh waqt ke saath apne aap badal jata hai
-- (pending + due_date nikal gayi). Store karenge to kisi ko roz update karna padega. Query me nikaalenge.
CREATE TYPE fee_status    AS ENUM ('pending', 'paid');
CREATE TYPE payment_method AS ENUM ('cash', 'upi', 'card', 'bank');

-- fees = "kitna dena hai"
CREATE TABLE fees (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  student_id   UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,                      -- "December 2026 fee"
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),   -- paisa hamesha integer paise me, float me kabhi nahi
  due_date     DATE NOT NULL,
  status       fee_status NOT NULL DEFAULT 'pending',
  paid_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_fees_student ON fees (tenant_id, student_id, due_date DESC);   -- DESC: sabse nayi due pehle

-- fee_payments = "kab, kisne, kaise diya" (hisaab ka record, kabhi delete nahi)
CREATE TABLE fee_payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  fee_id          UUID NOT NULL REFERENCES fees(id),     -- RESTRICT: payment ho chuki fee delete nahi hogi
  amount_paise    INTEGER NOT NULL CHECK (amount_paise > 0),
  method          payment_method NOT NULL,
  idempotency_key TEXT NOT NULL,                         -- client ka diya unique key (double click / retry se bachav)
  paid_by         UUID NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, idempotency_key),   -- wahi request dobara aaye to DB duplicate rok de
  UNIQUE (fee_id)                        -- LAST DEFENCE: ek fee ki sirf ek payment. Code me bug ho tab bhi double payment nahi
);
Ek idea jo yaad rakhna: UNIQUE (fee_id) aur UNIQUE (tenant_id, idempotency_key) DB ki taraf se aakhri deewar hain. Code me check hote hain, par code me bug aa sakta hai, constraint nahi chukta. Paise ke case me hamesha dono rakho.
Migration chalao (Phase 1 ka data bacha ke)
Purana data rakhna ho (centre, admin, teacher) to down -v mat karo, seedha yeh file DB me chala do:
cd D:\Tution-managemtn-hub
docker cp db/migrations/002_academic.sql tutorhub-postgres:/tmp/002.sql
docker exec tutorhub-postgres psql -U tutorhub -d tutorhub -v ON_ERROR_STOP=1 -f /tmp/002.sql
docker exec tutorhub-postgres psql -U tutorhub -d tutorhub -c "\dt"
-v ON_ERROR_STOP=1 ka matlab: koi bhi SQL fail ho to wahi ruk jao, aage mat chalo. -f file chalata hai. Ab \dt me 10 tables dikhni chahiye (tenants, users, refresh_tokens, students, parent_student_link, batches, batch_students, attendance, fees, fee_payments).
Fresh start chahiye (sab mitake 001 + 002 dono apne aap chalein): docker compose down -v phir docker compose up -d (isme 002_academic.sql apne aap chalegi kyunki file db/migrations me hai).
Agar pehle Phase 1 me kisi student role wale user ko banaya ho (profile row ke bina), to woh adhoora hai. Simple rasta: down -v karke naye sire se test data banao.
3. Step 2: Shared neev (errors, validate, schemas, pagination)
Pehle woh cheezein jo Phase 2 ki saari files use karengi.
3.1 src/errors.js: neeche sirf yeh class jodo
// src/errors.js (file ke aakhir me add karo, baaki waise hi)
// 404: record mila hi nahi (ya dusre center ka hai, jo hamare liye "mila hi nahi" hai).
export class NotFoundError extends AppError {
  constructor(message = "Not found") { super(404, message, "NOT_FOUND"); }
}
3.2 src/middleware/errorHandler.js: Postgres ke errors ko sahi HTTP status
Problem: URL me galat id (/students/abc) gayi to Postgres 22P02 invalid input syntax for type uuid phekta hai, aur humara handler use 500 bana deta hai. Yeh client ki galti hai (400), server ki nahi. Isliye Postgres ke jaane-pehchane error codes ko ek table se HTTP me badalte hain.
Tumne errorHandler me apna logging bhi jodi hai, isliye poori file replace mat karo. Bas yeh do tukde jodo:
// (1) File ke upar, imports ke neeche: Postgres error code -> [HTTP status, code, message]
const PG_ERRORS = {
  "22P02": [400, "BAD_VALUE", "Invalid id or value format"],            // invalid_text_representation: galat uuid / galat enum
  "22007": [400, "BAD_DATE", "Invalid date"],                           // invalid_datetime_format
  "22008": [400, "BAD_DATE", "Date is out of range"],                   // datetime_field_overflow (jaise 2026-02-31)
  "23503": [400, "BAD_REFERENCE", "Referenced record does not exist"],   // foreign_key_violation
  "23514": [400, "RULE_VIOLATION", "Value breaks a database rule"],      // check_violation
  "23505": [409, "DUPLICATE", "Record already exists"],                  // unique_violation (jo service ne khud nahi pakda)
};

// (2) errorHandler ke andar, `if (err instanceof AppError) { ... }` ke TURANT BAAD:
const mapped = PG_ERRORS[err.code];   // err.code nahi hai ya pata nahi => undefined
if (mapped) {
  const [status, code, message] = mapped;   // array destructuring
  return res.status(status).json({ error: { code, message } });
}
Fayda: har route me try/catch nahi likhna, ek jagah se sab. Dhyan: DB ka asli message (jisme table/column ka naam hota hai) client ko nahi bhejte, sirf apna safe message.
3.3 src/middleware/validate.js: ab query aur params bhi (poori file replace)
Express 5 ki baat: tumhare paas Express 5 hai, jisme req.query sirf padhne layak hai (use assign karoge to error aayega). Isliye validate kiya hua query hum req.valid.query me rakhenge, aur body pehle ki tarah req.body me.
// src/middleware/validate.js
import { BadRequestError } from "../errors.js";

// validate(schema)              => req.body check (pehle jaisa)
// validate(schema, "query")     => ?page=1&limit=20 jaisi query string check
// Dusra parameter ka default "body": `source = "body"` (default parameter).
export const validate = (schema, source = "body") => (req, res, next) => {
  const result = schema.safeParse(req[source]);   // req["body"] ya req["query"]: square bracket se naam variable me
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return next(new BadRequestError("Validation failed", details));
  }
  if (source === "body") {
    req.body = result.data;
  } else {
    // `...req.valid` = purani cheezein rakho, phir naya jodo. `[source]: ...` = key ka naam variable se (computed key).
    req.valid = { ...req.valid, [source]: result.data };
  }
  next();
};
3.4 src/schemas.js: neeche yeh jodo
// src/schemas.js (file ke aakhir me add karo; upar `import { z } from "zod";` pehle se hai)
export const uuidField = z.string().uuid();

// "2026-12-03" format. Asli tareekh hai ya nahi (jaise 31 Feb) Postgres khud check karta hai (errorHandler me 22008 => 400).
export const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

// Pagination: ?page=2&limit=20. Query string me sab string hota hai, isliye z.coerce.number().
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),   // max 100: koi limit=1000000 maang ke server na dabaye
});
3.5 src/pagination.js (nayi file)
// src/pagination.js
// OFFSET: page 3, limit 20 => pehli 40 rows chhodo => (3 - 1) * 20 = 40
export const offsetOf = ({ page, limit }) => (page - 1) * limit;

// Ek jaisa response shape: { data: [...], meta: { page, limit, total, totalPages } }
export const paged = (rows, total, { page, limit }) => ({
  data: rows,
  meta: { page, limit, total, totalPages: Math.ceil(total / limit) },   // Math.ceil = upar round (41 rows / 20 = 3 pages)
});
Pagination kyu: GET /students me 5,000 rows ek saath bhejoge to server, network aur browser teeno dabenge. LIMIT aur OFFSET se sirf ek page. Yeh offset pagination hai: simple, par bahut bade page number pe dheema (DB ko pehli N rows gin ke chhodni padti hain). Bade/live data ke liye keyset pagination (WHERE id > last_seen_id LIMIT 20) behtar hai. Interview me dono ka farq poochte hain.
4. Step 3: Students, parent link, accessService
Concept: object-level authorization (IDOR / BOLA). authorize("teacher") sirf batata hai ki tum teacher ho. Par GET /students/:id me :id URL se aata hai, koi bhi kisi bhi id ko try kar sakta hai (1, 2, 3... ya uuid copy karke). Agar hum sirf role dekhein, to ek teacher dusre teacher ke student ka data dekh lega, ek parent kisi aur ke bachche ka. Isliye har record pe poochna padta hai: "is user ka is record par haq hai?" Yeh check ek hi jagah (accessService) me rakhte hain taaki koi route bhool na jaye.
404 vs 403: dusre center ka record tenant_id filter ki wajah se mile hi nahi, to 404. Apne center me hai par haq nahi, to 403.
4.1 src/repositories/studentRepository.js
// src/repositories/studentRepository.js
import { pool } from "../db.js";

// Teacher ko sirf apne batches ke students dikhte hain; admin ko sab.
// `$2::uuid IS NULL` ka trick: teacherId null aaye (admin) to filter lagta hi nahi, ek hi query dono ke kaam aati hai.
// `::uuid` = type cast (Postgres ko batao ki $2 uuid hai, warna NULL ka type samajh nahi aata).
const VISIBLE = `
  s.tenant_id = $1
  AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM batch_students bs
        JOIN batches b ON b.id = bs.batch_id
        WHERE bs.student_id = s.id AND b.teacher_id = $2))`;

export const studentRepository = {
  async create({ tenantId, userId, rollNo }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO students (tenant_id, user_id, roll_no) VALUES ($1, $2, $3)
       RETURNING id, tenant_id, user_id, roll_no`,
      [tenantId, userId, rollNo]
    );
    return rows[0];
  },

  // tenantId hamesha pehle parameter me: har query tenant se bandhi rahe.
  async findById(tenantId, id, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.user_id, s.roll_no, u.name, u.email
       FROM students s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.tenant_id = $2`,
      [id, tenantId]
    );
    return rows[0] ?? null;
  },

  async findByUserId(tenantId, userId, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.user_id, s.roll_no, u.name, u.email
       FROM students s JOIN users u ON u.id = s.user_id
       WHERE s.user_id = $1 AND s.tenant_id = $2`,
      [userId, tenantId]
    );
    return rows[0] ?? null;
  },

  // ORDER BY me tie-breaker (s.id) zaroori: warna same naam wale students page badalne pe idhar-udhar ho sakte hain.
  async list({ tenantId, teacherId, limit, offset }, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.roll_no, u.name, u.email
       FROM students s JOIN users u ON u.id = s.user_id
       WHERE ${VISIBLE}
       ORDER BY u.name, s.id
       LIMIT $3 OFFSET $4`,
      [tenantId, teacherId ?? null, limit, offset]
    );
    return rows;
  },

  // count(*) Postgres me bigint hota hai aur node-pg use string deta hai, isliye ::int se number banao.
  async count({ tenantId, teacherId }, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total FROM students s WHERE ${VISIBLE}`,
      [tenantId, teacherId ?? null]
    );
    return rows[0].total;
  },

  // Parent ke bachche.
  async listChildren(tenantId, parentId, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.roll_no, u.name
       FROM parent_student_link l
       JOIN students s ON s.id = l.student_id
       JOIN users u ON u.id = s.user_id
       WHERE l.parent_id = $1 AND s.tenant_id = $2
       ORDER BY u.name`,
      [parentId, tenantId]
    );
    return rows;
  },

  // rowCount > 0 => kam se kam ek row mili => true/false me badal diya.
  async isParentOf(parentId, studentId, db = pool) {
    const r = await db.query(
      "SELECT 1 FROM parent_student_link WHERE parent_id = $1 AND student_id = $2",
      [parentId, studentId]
    );
    return r.rowCount > 0;
  },

  async teachesStudent(teacherId, studentId, db = pool) {
    const r = await db.query(
      `SELECT 1 FROM batch_students bs JOIN batches b ON b.id = bs.batch_id
       WHERE bs.student_id = $1 AND b.teacher_id = $2 LIMIT 1`,
      [studentId, teacherId]
    );
    return r.rowCount > 0;
  },

  // ON CONFLICT DO NOTHING: link pehle se hai to chup-chap chhod do (idempotent).
  async linkParent(parentId, studentId, db = pool) {
    await db.query(
      "INSERT INTO parent_student_link (parent_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [parentId, studentId]
    );
  },
};
4.2 src/services/accessService.js (yahi poore Phase 2 ka dil hai)
// src/services/accessService.js
import { studentRepository } from "../repositories/studentRepository.js";
import { batchRepository } from "../repositories/batchRepository.js";   // Step 4 me banegi
import { NotFoundError, ForbiddenError } from "../errors.js";

export const accessService = {
  // "Kya yeh user is student ko dekh sakta hai?" Haan to student ka data wapas (dobara query na karni pade).
  async assertCanViewStudent(auth, studentId) {
    // Tenant filter yahin lag gaya: dusre center ka student mile hi nahi => 404.
    const student = await studentRepository.findById(auth.tenantId, studentId);
    if (!student) throw new NotFoundError("Student not found");

    let allowed = false;
    switch (auth.role) {                       // switch: ek value ke hisaab se alag raaste
      case "admin":   allowed = true; break;    // break na likho to neeche wala case bhi chal jata hai
      case "student": allowed = student.user_id === auth.userId; break;
      case "parent":  allowed = await studentRepository.isParentOf(auth.userId, studentId); break;
      case "teacher": allowed = await studentRepository.teachesStudent(auth.userId, studentId); break;
    }
    if (!allowed) throw new ForbiddenError("You cannot access this student");
    return student;
  },

  // "Kya yeh user is batch ko chala sakta hai?" Admin: koi bhi. Teacher: sirf apna.
  async assertCanManageBatch(auth, batchId) {
    const batch = await batchRepository.findById(auth.tenantId, batchId);
    if (!batch) throw new NotFoundError("Batch not found");
    if (auth.role !== "admin" && batch.teacher_id !== auth.userId) {
      throw new ForbiddenError("This is not your batch");
    }
    return batch;
  },
};
4.3 src/services/studentService.js
// src/services/studentService.js
import { studentRepository } from "../repositories/studentRepository.js";
import { userRepository } from "../repositories/userRepository.js";
import { accessService } from "./accessService.js";
import { NotFoundError, BadRequestError } from "../errors.js";
import { offsetOf, paged } from "../pagination.js";

export const studentService = {
  async list(auth, pg) {
    const teacherId = auth.role === "teacher" ? auth.userId : null;   // teacher => apne students; admin => null => sab
    // Promise.all: dono query ek saath chalti hain (ek ke baad ek nahi), total samay kam. Dono alag connection leti hain.
    const [rows, total] = await Promise.all([
      studentRepository.list({ tenantId: auth.tenantId, teacherId, limit: pg.limit, offset: offsetOf(pg) }),
      studentRepository.count({ tenantId: auth.tenantId, teacherId }),
    ]);
    return paged(rows, total, pg);
  },

  get(auth, studentId) {
    return accessService.assertCanViewStudent(auth, studentId);
  },

  async getMe(auth) {
    const student = await studentRepository.findByUserId(auth.tenantId, auth.userId);
    if (!student) throw new NotFoundError("Student profile not found");
    return student;
  },

  listChildren(auth) {
    return studentRepository.listChildren(auth.tenantId, auth.userId);
  },

  async linkParent(auth, studentId, parentUserId) {
    const student = await studentRepository.findById(auth.tenantId, studentId);
    if (!student) throw new NotFoundError("Student not found");
    const parent = await userRepository.findById(parentUserId);
    // Parent isi center ka aur role "parent" hi hona chahiye (dusre center ke user ko jodne se bachav).
    if (!parent || parent.tenant_id !== auth.tenantId || parent.role !== "parent") {
      throw new BadRequestError("parentUserId is not a parent of your center");
    }
    await studentRepository.linkParent(parentUserId, studentId);
    return { linked: true };
  },
};
4.4 src/services/userService.js (poori file replace): student bane to uski profile bhi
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
4.5 src/routes/userRoutes.js (poori file replace)
// src/routes/userRoutes.js
import { Router } from "express";
import { z } from "zod";
import { userService } from "../services/userService.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/authenticate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { emailField, passwordField, nameField } from "../schemas.js";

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
4.6 src/routes/studentRoutes.js (nayi file)
Yahan abhi sirf student wale endpoints hain. Attendance aur fees wale endpoints baad ke steps me isi file me jodenge. Dhyan: authenticate ab app.js me mount par lagega (Step 7), isliye is file me nahi.
// src/routes/studentRoutes.js
import { Router } from "express";
import { z } from "zod";
import { studentService } from "../services/studentService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { paginationQuery, uuidField } from "../schemas.js";

const linkParentSchema = z.object({ parentUserId: uuidField });

const router = Router();

// ORDER MATTER KARTA HAI: "/me" aur "/my-children" pehle, warna "/:studentId" unhe bhi "id" samajh kar pakad lega.
router.get("/", authorize("admin", "teacher"), validate(paginationQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await studentService.list(req.auth, req.valid.query));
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
5. Step 4: Batches aur batch me students jodna
Batch = ek class ka group (jaise "10-A Maths"), jisme ek teacher aur kai students. Teacher apna batch khud bana sakta hai (teacher wo khud hoga), admin kisi bhi teacher ke naam pe bana sakta hai.
5.1 src/repositories/batchRepository.js
// src/repositories/batchRepository.js
import { pool } from "../db.js";

// Teacher ko sirf apne batch; admin ko sab (null => filter nahi). Wahi trick jo students me tha.
const VISIBLE = "tenant_id = $1 AND ($2::uuid IS NULL OR teacher_id = $2)";

export const batchRepository = {
  async create({ tenantId, teacherId, name, classLevel, subject }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO batches (tenant_id, teacher_id, name, class_level, subject)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, teacher_id, name, class_level, subject`,
      [tenantId, teacherId, name, classLevel, subject ?? null]   // subject na ho to undefined => null (DB me NULL)
    );
    return rows[0];
  },

  async findById(tenantId, id, db = pool) {
    const { rows } = await db.query(
      "SELECT id, teacher_id, name, class_level, subject FROM batches WHERE id = $1 AND tenant_id = $2",
      [id, tenantId]
    );
    return rows[0] ?? null;
  },

  async list({ tenantId, teacherId, limit, offset }, db = pool) {
    const { rows } = await db.query(
      `SELECT id, teacher_id, name, class_level, subject
       FROM batches WHERE ${VISIBLE}
       ORDER BY name, id LIMIT $3 OFFSET $4`,
      [tenantId, teacherId ?? null, limit, offset]
    );
    return rows;
  },

  async count({ tenantId, teacherId }, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total FROM batches WHERE ${VISIBLE}`,
      [tenantId, teacherId ?? null]
    );
    return rows[0].total;
  },

  // Kitne ids sach me is center ke students hain? (galat ya dusre center ke ids pakadne ke liye)
  // `id = ANY($2::uuid[])` = "id is list me kahin bhi hai". node-pg JS array ko Postgres array bana deta hai.
  async countStudentsInTenant(tenantId, studentIds, db = pool) {
    const { rows } = await db.query(
      "SELECT count(*)::int AS n FROM students WHERE tenant_id = $1 AND id = ANY($2::uuid[])",
      [tenantId, studentIds]
    );
    return rows[0].n;
  },

  // Bulk insert ek hi SQL me (loop me 100 INSERT nahi). SELECT se rows banti hain, ON CONFLICT DO NOTHING se
  // jo pehle se batch me hain unhe chhod do. rowCount = kitne naye jude.
  async addStudents(batchId, tenantId, studentIds, db = pool) {
    const r = await db.query(
      `INSERT INTO batch_students (batch_id, student_id)
       SELECT $1::uuid, s.id FROM students s
       WHERE s.tenant_id = $2 AND s.id = ANY($3::uuid[])
       ON CONFLICT DO NOTHING`,
      [batchId, tenantId, studentIds]
    );
    return r.rowCount;
  },

  async listStudents(batchId, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id, s.roll_no, u.name
       FROM batch_students bs
       JOIN students s ON s.id = bs.student_id
       JOIN users u ON u.id = s.user_id
       WHERE bs.batch_id = $1
       ORDER BY u.name, s.id`,
      [batchId]
    );
    return rows;
  },
};
5.2 src/services/batchService.js
// src/services/batchService.js
import { batchRepository } from "../repositories/batchRepository.js";
import { userRepository } from "../repositories/userRepository.js";
import { accessService } from "./accessService.js";
import { BadRequestError, ConflictError } from "../errors.js";
import { offsetOf, paged } from "../pagination.js";

export const batchService = {
  async create(auth, { name, classLevel, subject, teacherId }) {
    let ownerId;
    if (auth.role === "teacher") {
      ownerId = auth.userId;             // teacher apne naam se hi bana sakta hai (body ka teacherId ignore)
    } else {
      // admin: batch kis teacher ka hai, yeh batana padega, aur woh isi center ka teacher ho.
      if (!teacherId) throw new BadRequestError("teacherId is required when an admin creates a batch");
      const teacher = await userRepository.findById(teacherId);
      if (!teacher || teacher.tenant_id !== auth.tenantId || teacher.role !== "teacher") {
        throw new BadRequestError("teacherId is not a teacher of your center");
      }
      ownerId = teacherId;
    }
    try {
      return await batchRepository.create({ tenantId: auth.tenantId, teacherId: ownerId, name, classLevel, subject });
    } catch (err) {
      if (err.code === "23505") throw new ConflictError("A batch with this name already exists");
      throw err;
    }
  },

  async list(auth, pg) {
    const teacherId = auth.role === "teacher" ? auth.userId : null;
    const [rows, total] = await Promise.all([
      batchRepository.list({ tenantId: auth.tenantId, teacherId, limit: pg.limit, offset: offsetOf(pg) }),
      batchRepository.count({ tenantId: auth.tenantId, teacherId }),
    ]);
    return paged(rows, total, pg);
  },

  async addStudents(auth, batchId, studentIds) {
    await accessService.assertCanManageBatch(auth, batchId);   // apna batch ho ya admin
    const unique = [...new Set(studentIds)];                   // Set duplicate hata deta hai, `[...]` use wapas array banata hai
    const found = await batchRepository.countStudentsInTenant(auth.tenantId, unique);
    if (found !== unique.length) throw new BadRequestError("Some students were not found in your center");
    const added = await batchRepository.addStudents(batchId, auth.tenantId, unique);
    return { requested: unique.length, added, alreadyInBatch: unique.length - added };
  },

  async listStudents(auth, batchId) {
    await accessService.assertCanManageBatch(auth, batchId);
    return batchRepository.listStudents(batchId);
  },
};
5.3 src/routes/batchRoutes.js
// src/routes/batchRoutes.js
import { Router } from "express";
import { z } from "zod";
import { batchService } from "../services/batchService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { nameField, paginationQuery, uuidField } from "../schemas.js";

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
Yaad rakhne wali baatein:
• addStudents me do check hain: (1) batch tumhara hai? (2) saare student ids isi center ke hain? Dusra check na ho to koi dusre center ka student id daalke use apne batch me kheench sakta tha.
• INSERT ... SELECT ... ON CONFLICT DO NOTHING ek hi statement me bulk kaam karta hai: loop me 100 INSERT = 100 network trips, yeh ek trip.
• [...new Set(array)] duplicate hatane ka sabse chhota tareeka.
6. Step 5: Attendance (bulk upsert, LEFT JOIN, summary)
Phase 0 me hamne attendance loop me ek-ek row INSERT karke likhi thi. 100 bachche = 100 SQL = 100 network trips. Ab ek hi SQL me poori class, aur dobara submit karo to update (idempotent).
Do chhote sudhar pehle:
1.  $1::uuid cast: INSERT ... SELECT $1, ... me Postgres ko $1 ka type nahi pata chalta (woh text maan leta hai) aur uuid column me text daalne se error aata hai. Isliye SELECT me parameter ke saath ::uuid jaisa cast likhna padta hai. Pichhle step ke batchRepository.addStudents me maine yahi sudhar kar diya hai (SELECT $1::uuid, s.id), wahan bhi check kar lena. VALUES ($1, $2) me type column se mil jata hai, isliye wahan cast nahi chahiye.
2.  DATE ka classic bug: node-pg Postgres ke DATE ko JavaScript Date (tumhare timezone ke midnight) bana deta hai. India (UTC+5:30) me 2026-12-03 JSON me 2026-12-02T18:30:00.000Z ban ke aata hai, yaani ek din pehle! Fix: DATE ko string hi rehne do. src/db.js me const { Pool } = pg; ke neeche yeh ek line jodo:
// src/db.js: `const { Pool } = pg;` ke TURANT neeche
// 1082 = Postgres ke DATE type ka id (OID). Parser ko bol rahe hain: jo string aaya wahi rehne do, Date object mat banao.
pg.types.setTypeParser(1082, (value) => value);
6.1 src/repositories/attendanceRepository.js
// src/repositories/attendanceRepository.js
import { pool } from "../db.js";

export const attendanceRepository = {
  // Kitne diye gaye students sach me is batch me hain?
  async countBatchMembers(batchId, studentIds, db = pool) {
    const { rows } = await db.query(
      "SELECT count(*)::int AS n FROM batch_students WHERE batch_id = $1 AND student_id = ANY($2::uuid[])",
      [batchId, studentIds]
    );
    return rows[0].n;
  },

  // POORI class ek SQL me.
  // unnest($5::uuid[], $6::text[]) = do arrays ko row-row jod kar table bana deta hai:
  //   ids = [a, b], statuses = [present, absent]  =>  (a, present), (b, absent)
  // ON CONFLICT ... DO UPDATE = row pehle se hai to INSERT ki jagah UPDATE (isi se dobara submit safe hai).
  // EXCLUDED = "jo nayi row daalne wale the" uski values.
  async bulkUpsert({ tenantId, batchId, date, markedBy, studentIds, statuses }, db = pool) {
    await db.query(
      `INSERT INTO attendance (tenant_id, batch_id, student_id, att_date, status, marked_by)
       SELECT $1::uuid, $2::uuid, x.student_id, $3::date, x.status::attendance_status, $4::uuid
       FROM unnest($5::uuid[], $6::text[]) AS x(student_id, status)
       ON CONFLICT (batch_id, student_id, att_date)
       DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by, updated_at = now()`,
      [tenantId, batchId, date, markedBy, studentIds, statuses]
    );
  },

  // Us din ki poori list. LEFT JOIN: jis bachche ki attendance abhi lagi hi nahi, uski bhi row aayegi
  // (status = NULL). Normal JOIN (INNER) use karte to wo bachche list se gayab ho jaate.
  async listForBatchDate(batchId, date, db = pool) {
    const { rows } = await db.query(
      `SELECT s.id AS student_id, u.name, s.roll_no, a.status
       FROM batch_students bs
       JOIN students s ON s.id = bs.student_id
       JOIN users u ON u.id = s.user_id
       LEFT JOIN attendance a
              ON a.batch_id = bs.batch_id AND a.student_id = bs.student_id AND a.att_date = $2::date
       WHERE bs.batch_id = $1
       ORDER BY u.name, s.id`,
      [batchId, date]
    );
    return rows;
  },

  async historyForStudent(tenantId, studentId, from, to, db = pool) {
    const { rows } = await db.query(
      `SELECT a.att_date, a.status, b.name AS batch
       FROM attendance a JOIN batches b ON b.id = a.batch_id
       WHERE a.student_id = $1 AND a.tenant_id = $2 AND a.att_date BETWEEN $3::date AND $4::date
       ORDER BY a.att_date DESC, b.name`,
      [studentId, tenantId, from, to]
    );
    return rows;
  },

  // count(*) FILTER (WHERE ...) = ek hi query me alag-alag shart wali ginti (4 query nahi).
  async summaryForStudent(tenantId, studentId, from, to, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int                                   AS total,
              count(*) FILTER (WHERE status = 'present')::int AS present,
              count(*) FILTER (WHERE status = 'absent')::int  AS absent,
              count(*) FILTER (WHERE status = 'late')::int    AS late
       FROM attendance
       WHERE student_id = $1 AND tenant_id = $2 AND att_date BETWEEN $3::date AND $4::date`,
      [studentId, tenantId, from, to]
    );
    return rows[0];
  },
};
6.2 src/services/attendanceService.js
// src/services/attendanceService.js
import { attendanceRepository } from "../repositories/attendanceRepository.js";
import { accessService } from "./accessService.js";
import { BadRequestError } from "../errors.js";

// "2026-12-03" format ki aaj ki tareekh (UTC). Dhyan: UTC hai, isliye India me raat 12 se subah 5:30 tak "kal" aayega.
const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

export const attendanceService = {
  async mark(auth, batchId, { date, records }) {
    await accessService.assertCanManageBatch(auth, batchId);   // apna batch ya admin

    const studentIds = records.map((r) => r.studentId);        // .map: har item se ek field nikal ke nayi list
    if (new Set(studentIds).size !== studentIds.length) {
      throw new BadRequestError("Duplicate studentId in records");
    }
    // Saare students is batch ke hone chahiye (batch ke bahar ka student mark na ho).
    const members = await attendanceRepository.countBatchMembers(batchId, studentIds);
    if (members !== studentIds.length) {
      throw new BadRequestError("Some students are not in this batch");
    }

    // Ek hi SQL statement apne aap me atomic hai (ya sab rows, ya koi nahi), alag transaction ki zaroorat nahi.
    await attendanceRepository.bulkUpsert({
      tenantId: auth.tenantId,
      batchId,
      date,
      markedBy: auth.userId,
      studentIds,
      statuses: records.map((r) => r.status),
    });
    return { date, saved: records.length };
  },

  async listForDate(auth, batchId, date) {
    const batch = await accessService.assertCanManageBatch(auth, batchId);
    const students = await attendanceRepository.listForBatchDate(batchId, date);
    const marked = students.filter((s) => s.status !== null).length;   // .filter: shart pe khara utarne wale
    return { date, batch: batch.name, total: students.length, marked, students };
  },

  // Student/parent/teacher/admin: pehle object-level check, phir data.
  async forStudent(auth, studentId, { from, to }) {
    await accessService.assertCanViewStudent(auth, studentId);
    const toDate = to ?? isoDate(Date.now());
    const fromDate = from ?? isoDate(Date.now() - 30 * 24 * 60 * 60 * 1000);   // default: pichhle 30 din
    if (fromDate > toDate) throw new BadRequestError("'from' must not be after 'to'");   // "YYYY-MM-DD" strings seedhe compare ho jaati hain

    const [records, summary] = await Promise.all([
      attendanceRepository.historyForStudent(auth.tenantId, studentId, fromDate, toDate),
      attendanceRepository.summaryForStudent(auth.tenantId, studentId, fromDate, toDate),
    ]);
    // Percentage ki paribhasha: (present + late) / total. Late bhi aaya hua maana. Total 0 ho to null (0 se divide nahi).
    const percentage = summary.total === 0 ? null : Math.round(((summary.present + summary.late) / summary.total) * 100);
    return { from: fromDate, to: toDate, summary: { ...summary, percentage }, records };
  },
};
6.3 src/routes/attendanceRoutes.js (nayi file)
// src/routes/attendanceRoutes.js
import { Router } from "express";
import { z } from "zod";
import { attendanceService } from "../services/attendanceService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { dateField, uuidField } from "../schemas.js";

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
6.4 src/routes/studentRoutes.js me jodo: bachche ki attendance
File ke upar imports me dateField jodo (import { paginationQuery, uuidField, dateField } from "../schemas.js";), attendanceService import karo, aur // (attendance aur fees ke routes yahin aayenge...) wali line ki jagah yeh likho:
// studentRoutes.js ke upar imports me:
import { attendanceService } from "../services/attendanceService.js";

const attendanceQuery = z.object({ from: dateField.optional(), to: dateField.optional() });

// GET /students/:studentId/attendance?from=2026-11-01&to=2026-11-30
router.get("/:studentId/attendance", validate(attendanceQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await attendanceService.forStudent(req.auth, req.params.studentId, req.valid.query));
}));
Yaad rakhne wali baatein:
• Bulk upsert = INSERT ... SELECT ... FROM unnest(...) ON CONFLICT DO UPDATE. Ek trip, idempotent.
• UNIQUE (batch_id, student_id, att_date) hi upsert ko mumkin banata hai: ON CONFLICT ko pata hona chahiye ki "conflict" kis jodi pe.
• LEFT JOIN wahan jahan "data na ho tab bhi row chahiye" (unmarked students).
• FILTER se ek query me kai ginti.
7. Step 6: Fees (idempotent payment, SELECT FOR UPDATE)
Yeh interview ka sabse pasandida hissa hai ("payment system design karo"). Teen concepts:
1. Idempotency: parent ne "Pay" dabaya, network atka, usne dobara dabaya. Bina idempotency ke do payment. Solution: client har "pay" ke liye ek unique Idempotency-Key bhejta hai (frontend jab payment dialog khulta hai tab ek uuid banata hai). Server wahi key dobara dekhe to naya kaam nahi karta, pichla result lauta deta hai.
2. Row lock (SELECT ... FOR UPDATE): do request ek hi fee ke liye ek saath aayein (alag keys, jaise admin aur parent dono ne pay kiya). Bina lock ke dono dekhte "fee pending hai" aur dono payment likh dete. FOR UPDATE us fee row ko lock kar deta hai, doosri request tab tak ruki rehti hai jab tak pehli commit na kare, phir use paid dikhta hai.
Request A (key K1)                      Request B (key K2, wahi fee)
BEGIN                                   BEGIN
SELECT fee FOR UPDATE   (lock mila)     SELECT fee FOR UPDATE   (RUKA hua...)
status = pending, theek
INSERT payment, UPDATE fee -> paid
COMMIT                  (lock chhuta)   (ab row milti hai, status = paid)
                                        -> 409 "already paid"
3. Last defence: upar ke dono code ke checks hain. Code me bug aaye tab bhi DB ke UNIQUE (fee_id) aur UNIQUE (tenant_id, idempotency_key) double payment hone nahi denge.
Aur do niyam: paisa hamesha integer paise me (amount_paise, 100 paise = 1 rupee, frontend 100 se divide karke dikhaye). "overdue" ko store nahi karte, query me nikaalte hain (status = 'pending' aur due_date nikal gayi).
7.1 src/repositories/feeRepository.js
// src/repositories/feeRepository.js
import { pool } from "../db.js";

// is_overdue: status pending ho AUR due_date aaj (India ki tareekh) se pehle ki ho.
// `now() AT TIME ZONE 'Asia/Kolkata'` = abhi India me kitne baje, `::date` se sirf tareekh.
// (CURRENT_DATE server ke timezone me hota, jo container me UTC hai, isliye India me raat ko galat aata.)
const FEE_COLUMNS = `id, title, amount_paise, due_date, status, paid_at,
  (status = 'pending' AND due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date) AS is_overdue`;

export const feeRepository = {
  async create({ tenantId, studentId, title, amountPaise, dueDate }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO fees (tenant_id, student_id, title, amount_paise, due_date)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, student_id, title, amount_paise, due_date, status`,
      [tenantId, studentId, title, amountPaise, dueDate]
    );
    return rows[0];
  },

  // `$3::fee_status IS NULL OR status = $3::fee_status` = optional filter (status na do to sab).
  async listForStudent({ tenantId, studentId, status, limit, offset }, db = pool) {
    const { rows } = await db.query(
      `SELECT ${FEE_COLUMNS} FROM fees
       WHERE tenant_id = $1 AND student_id = $2 AND ($3::fee_status IS NULL OR status = $3::fee_status)
       ORDER BY due_date DESC, id
       LIMIT $4 OFFSET $5`,
      [tenantId, studentId, status ?? null, limit, offset]
    );
    return rows;
  },

  async countForStudent({ tenantId, studentId, status }, db = pool) {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total FROM fees
       WHERE tenant_id = $1 AND student_id = $2 AND ($3::fee_status IS NULL OR status = $3::fee_status)`,
      [tenantId, studentId, status ?? null]
    );
    return rows[0].total;
  },

  // FOR UPDATE: yeh row ab lock hai. Dusri transaction yahi row FOR UPDATE se maange to RUKEGI, transaction khatam hone tak.
  // Isliye yeh sirf transaction ke andar (client ke saath) call karna.
  async findByIdForUpdate(tenantId, id, db = pool) {
    const { rows } = await db.query(
      "SELECT id, student_id, amount_paise, status FROM fees WHERE id = $1 AND tenant_id = $2 FOR UPDATE",
      [id, tenantId]
    );
    return rows[0] ?? null;
  },

  async markPaid(id, db = pool) {
    await db.query("UPDATE fees SET status = 'paid', paid_at = now() WHERE id = $1", [id]);
  },

  async findPaymentByKey(tenantId, key, db = pool) {
    const { rows } = await db.query(
      `SELECT id, fee_id, amount_paise, method, created_at
       FROM fee_payments WHERE tenant_id = $1 AND idempotency_key = $2`,
      [tenantId, key]
    );
    return rows[0] ?? null;
  },

  async createPayment({ tenantId, feeId, amountPaise, method, key, paidBy }, db = pool) {
    const { rows } = await db.query(
      `INSERT INTO fee_payments (tenant_id, fee_id, amount_paise, method, idempotency_key, paid_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, fee_id, amount_paise, method, created_at`,
      [tenantId, feeId, amountPaise, method, key, paidBy]
    );
    return rows[0];
  },
};
7.2 src/services/feeService.js
// src/services/feeService.js
import { withTransaction } from "../db.js";
import { feeRepository } from "../repositories/feeRepository.js";
import { studentRepository } from "../repositories/studentRepository.js";
import { accessService } from "./accessService.js";
import { NotFoundError, ForbiddenError, ConflictError } from "../errors.js";
import { offsetOf, paged } from "../pagination.js";

export const feeService = {
  async create(auth, { studentId, title, amountPaise, dueDate }) {
    // Student isi center ka hona chahiye (dusre center ke student pe fee na lag jaye).
    const student = await studentRepository.findById(auth.tenantId, studentId);
    if (!student) throw new NotFoundError("Student not found");
    return feeRepository.create({ tenantId: auth.tenantId, studentId, title, amountPaise, dueDate });
  },

  async listForStudent(auth, studentId, { status, page, limit }) {
    await accessService.assertCanViewStudent(auth, studentId);   // object-level check
    const pg = { page, limit };
    const [rows, total] = await Promise.all([
      feeRepository.listForStudent({ tenantId: auth.tenantId, studentId, status, limit, offset: offsetOf(pg) }),
      feeRepository.countForStudent({ tenantId: auth.tenantId, studentId, status }),
    ]);
    return paged(rows, total, pg);
  },

  // Payment: poora kaam EK transaction me, fee row lock karke.
  async pay(auth, feeId, { method }, idempotencyKey) {
    return withTransaction(async (client) => {
      // 1. Fee ko lock karo (aur tenant se bandho). Koi aur isi fee pe kaam kar raha ho to yahan ruko.
      const fee = await feeRepository.findByIdForUpdate(auth.tenantId, feeId, client);
      if (!fee) throw new NotFoundError("Fee not found");

      // 2. Parent sirf apne bachche ki fee bhar sakta hai (admin kisi bhi). Object-level check.
      if (auth.role === "parent") {
        const isMyChild = await studentRepository.isParentOf(auth.userId, fee.student_id, client);
        if (!isMyChild) throw new ForbiddenError("You cannot pay this fee");
      }

      // 3. Idempotency: yahi key pehle aa chuki hai?
      const existing = await feeRepository.findPaymentByKey(auth.tenantId, idempotencyKey, client);
      if (existing) {
        if (existing.fee_id !== fee.id) throw new ConflictError("This Idempotency-Key was already used for a different fee");
        return { payment: existing, replayed: true };   // wahi request dobara: pichla result, naya kaam nahi
      }

      // 4. Fee pehle se paid? (replay wali check ke BAAD, warna replay ko galti se 409 milta.)
      if (fee.status === "paid") throw new ConflictError("This fee is already paid");

      // 5. Likho: payment ka record + fee ko paid. Dono saath ya koi nahi (transaction).
      const payment = await feeRepository.createPayment({
        tenantId: auth.tenantId,
        feeId: fee.id,
        amountPaise: fee.amount_paise,      // amount client se nahi, DB ki fee se. Client ka diya amount par kabhi bharosa nahi.
        method,
        key: idempotencyKey,
        paidBy: auth.userId,
      }, client);
      await feeRepository.markPaid(fee.id, client);
      return { payment, replayed: false };
    });
  },
};
7.3 src/routes/feeRoutes.js (nayi file)
// src/routes/feeRoutes.js
import { Router } from "express";
import { z } from "zod";
import { feeService } from "../services/feeService.js";
import { validate } from "../middleware/validate.js";
import { authorize } from "../middleware/authorize.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { BadRequestError } from "../errors.js";
import { dateField, uuidField } from "../schemas.js";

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
7.4 src/routes/studentRoutes.js me jodo: bachche ki fees
studentRoutes.js ke upar imports me feeService jodo aur file ke aakhir me (export default router; se pehle) yeh likho:
// studentRoutes.js ke upar imports me:
import { feeService } from "../services/feeService.js";

// paginationQuery ke saath optional status filter: `.extend` = purane schema me naye fields jodna
const feesQuery = paginationQuery.extend({ status: z.enum(["pending", "paid"]).optional() });

// GET /students/:studentId/fees?status=pending&page=1&limit=20
router.get("/:studentId/fees", validate(feesQuery, "query"), asyncHandler(async (req, res) => {
  res.json(await feeService.listForStudent(req.auth, req.params.studentId, req.valid.query));
}));
Yaad rakhne wali baatein:
• Replay wali check "already paid" wali check se pehle hai. Ulta hota to ek hi request ko retry karne pe 409 milta (jabki use 200 chahiye).
• Amount DB ki fee se aata hai, client ke body se nahi (client kam amount bhej ke poori fee "paid" na kara le).
• FOR UPDATE sirf transaction me kaam ka hai: transaction khatam hote hi lock chhut jata hai.
• Yeh pessimistic locking hai (pehle lock, phir kaam). Doosra tareeka optimistic hai: row me version column, update ke time WHERE version = X, rowCount 0 aaye to kisi ne beech me badla, retry. Kam takkar wale kaam me optimistic achha, paise jaise kaam me pessimistic seedha aur surakshit.
8. Step 7: app.js jodo aur test karo
8.1 src/app.js
Naye imports upar jodo, aur app.use("/api/v1/users", userRoutes); ke neeche (par app.use(notFound); se pehle) teen line:
// src/app.js: imports me jodo
import studentRoutes from "./routes/studentRoutes.js";
import batchRoutes from "./routes/batchRoutes.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import feeRoutes from "./routes/feeRoutes.js";
import { authenticate } from "./middleware/authenticate.js";

// app.use("/api/v1/users", userRoutes); ke neeche:
// app.use(path, mw, router1, router2): request pehle authenticate se guzarti hai (EK baar), phir router1 me match dhundhti hai,
// na mile to router2 me. Isi liye in routers me alag se authenticate nahi likha.
app.use("/api/v1/students", authenticate, studentRoutes);
app.use("/api/v1/batches", authenticate, batchRoutes, attendanceRoutes);
app.use("/api/v1/fees", authenticate, feeRoutes);
Ab npm run dev. Terminal me auth service listening on :4001 aaye aur koi ERR_MODULE_NOT_FOUND na ho. Agar ho to batata hai kaunsi file ka naam ya import path galat hai (file naam ka upper/lower case bilkul wahi rakho jo import me hai).
8.2 Poora test (PowerShell)
Phase 1 ka data chahiye (sharma-classes center, rajesh@example.com admin, anita@example.com teacher). Agar down -v kar diya tha to pehle Phase 1 wale register-center aur teacher banane ke steps dobara chalao. Access token 15 minute ka hai, beech me 401 aaye to Login dobara chalao.
Pehle do helper function (ek baar paste karo). Api har response ka status rang ke saath dikhata hai (hara = theek, peela = error) aur JSON object wapas deta hai taaki hum id variable me rakh sakein.
$base = "http://localhost:4001/api/v1"

function Api($method, $path, $token, $body = $null, $extra = @{}) {
  $params = @{ Method = $method; Uri = "$base$path"; UseBasicParsing = $true; ContentType = "application/json"
               Headers = (@{ Authorization = "Bearer $token" } + $extra) }        # hashtable + hashtable = dono mil gaye
  if ($null -ne $body) { $params.Body = ($body | ConvertTo-Json -Depth 6) }
  try {
    $r = Invoke-WebRequest @params                                              # @params = splatting: hashtable ko arguments bana do
    Write-Host "OK   $($r.StatusCode)" -ForegroundColor Green
    if ($r.Content) { $r.Content | ConvertFrom-Json }
  } catch {
    Write-Host "FAIL $($_.Exception.Response.StatusCode.value__) $($_.ErrorDetails.Message)" -ForegroundColor Yellow
  }
}

function Login($email, $pw = "Password123") {
  Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType "application/json" -Body (@{ centerSlug = "sharma-classes"; email = $email; password = $pw } | ConvertTo-Json)
}
Ab ek-ek block chalao (har block ke aage likha hai kya aana chahiye):
# ---------- A. Taiyari ----------
$n = Get-Random -Maximum 9999                      # har baar naye email/roll no, taaki 409 na aaye
$admin   = (Login "rajesh@example.com").accessToken
$teacher = (Login "anita@example.com").accessToken

# ---------- B. Students aur parents (admin) ----------
$s1 = Api POST "/users" $admin @{ role="student"; name="Rohan Gupta"; email="rohan$n@example.com"; password="Password123"; rollNo="R$n" }   # OK 201, student.id aana chahiye
$s2 = Api POST "/users" $admin @{ role="student"; name="Priya Singh"; email="priya$n@example.com"; password="Password123"; rollNo="P$n" }
$p1 = Api POST "/users" $admin @{ role="parent"; name="Mr Gupta"; email="gupta$n@example.com"; password="Password123" }
$p2 = Api POST "/users" $admin @{ role="parent"; name="Mr Singh"; email="singh$n@example.com"; password="Password123" }
$sid1 = $s1.student.id; $sid2 = $s2.student.id

Api POST "/students/$sid1/parents" $admin @{ parentUserId = $p1.user.id }    # OK 201 { linked: true }
Api POST "/students/$sid2/parents" $admin @{ parentUserId = $p2.user.id }

# ---------- C. Batch (teacher khud banata hai) ----------
$b = Api POST "/batches" $teacher @{ name="10-A Maths $n"; classLevel=10; subject="Maths" }   # OK 201
$bid = $b.batch.id
Api POST "/batches/$bid/students" $teacher @{ studentIds = @($sid1, $sid2) }   # added: 2
Api POST "/batches/$bid/students" $teacher @{ studentIds = @($sid1) }          # added: 0, alreadyInBatch: 1 (dobara jodna safe)
Api GET  "/batches/$bid/students" $teacher                                     # 2 students

# ---------- D. Attendance ----------
$today = (Get-Date).ToString("yyyy-MM-dd")
Api POST "/batches/$bid/attendance" $teacher @{ date=$today; records=@( @{studentId=$sid1; status="present"}, @{studentId=$sid2; status="absent"} ) }   # saved: 2
Api POST "/batches/$bid/attendance" $teacher @{ date=$today; records=@( @{studentId=$sid1; status="present"}, @{studentId=$sid2; status="late"} ) }     # dobara: Priya ab late (upsert)
Api GET  "/batches/$bid/attendance?date=$today" $teacher                       # Priya late, total 2, marked 2

$pt1 = (Login "gupta$n@example.com").accessToken
$pt2 = (Login "singh$n@example.com").accessToken
Api GET "/students/$sid1/attendance" $pt1                                       # OK: summary total 1, present 1, percentage 100
Api GET "/students/$sid1/attendance" $pt2                                       # FAIL 403 (dusre ka bachcha)

# ---------- E. Fees ----------
$f = Api POST "/fees" $admin @{ studentId=$sid1; title="December 2026 fee"; amountPaise=250000; dueDate="2026-12-10" }   # 250000 paise = Rs 2500
$fid = $f.fee.id
Api GET "/students/$sid1/fees" $pt1                                             # data me fee, status pending, is_overdue false
$key = [guid]::NewGuid().ToString()                                             # naya unique key
Api POST "/fees/$fid/pay" $pt1 @{ method="upi" } @{ "Idempotency-Key" = $key }   # OK 201 (pehli payment)
Api POST "/fees/$fid/pay" $pt1 @{ method="upi" } @{ "Idempotency-Key" = $key }   # OK 200 (wahi key: replay, naya payment nahi)
Api POST "/fees/$fid/pay" $pt1 @{ method="upi" } @{ "Idempotency-Key" = [guid]::NewGuid().ToString() }   # FAIL 409 already paid
Api POST "/fees/$fid/pay" $pt2 @{ method="upi" } @{ "Idempotency-Key" = [guid]::NewGuid().ToString() }   # FAIL 403 (dusre ka bachcha)
Api POST "/fees/$fid/pay" $teacher @{ method="cash" } @{ "Idempotency-Key" = [guid]::NewGuid().ToString() } # FAIL 403 (teacher ka role nahi)
Api POST "/fees/$fid/pay" $pt1 @{ method="upi" }                                # FAIL 400 (Idempotency-Key nahi)

# ---------- F. Haq (access) aur validation ----------
$st1 = (Login "rohan$n@example.com").accessToken
Api GET "/students/me" $st1                                                      # OK, Rohan ki profile
Api GET "/students/$sid2" $st1                                                   # FAIL 403 (Rohan Priya ko nahi dekh sakta)
Api GET "/students/my-children" $pt1                                             # OK, 1 bachcha
$null = Api POST "/users" $admin @{ role="teacher"; name="Vikram"; email="vikram$n@example.com"; password="Password123" }
$teacher2 = (Login "vikram$n@example.com").accessToken
Api POST "/batches/$bid/attendance" $teacher2 @{ date=$today; records=@( @{studentId=$sid1; status="present"} ) }   # FAIL 403 This is not your batch
Api GET "/students/abc" $admin                                                   # FAIL 400 BAD_VALUE (galat uuid, 500 nahi)
Api POST "/batches/$bid/attendance" $teacher @{ date="2026-02-31"; records=@( @{studentId=$sid1; status="present"} ) }   # FAIL 400 BAD_DATE
Api GET "/students?page=0" $admin                                                # FAIL 400 validation
Api GET "/students?page=1&limit=1" $admin                                        # OK, meta me total, totalPages
Api GET "/batches" $pt1                                                          # FAIL 403 (parent batches nahi dekhta)

# ---------- G. DB me dekho ----------
docker exec tutorhub-postgres psql -U tutorhub -d tutorhub -c "SELECT status, count(*) FROM attendance GROUP BY status;"
docker exec tutorhub-postgres psql -U tutorhub -d tutorhub -c "SELECT fee_id, amount_paise, method, idempotency_key FROM fee_payments;"   # sirf EK row (replay se duplicate nahi bana)
Expected results ka saar:
Test
Expected
Student banao
201, student.id mili
Wahi students dobara batch me jodo
added: 0, alreadyInBatch: 1
Attendance dobara bhejo
Update hui (Priya late), duplicate row nahi
Parent apne bachche ki attendance
200, percentage: 100
Parent doosre ka bachcha
403
Pay pehli baar
201
Pay wahi key se
200 (replay)
Pay nayi key, already paid
409
Pay bina Idempotency-Key
400
Dusre teacher ka attendance
403
/students/abc
400 (500 nahi)
date="2026-02-31"
400
fee_payments table
Sirf 1 row
Common errors (Phase 2):
Error
Wajah
Fix
relation "students" does not exist
Migration 002 chali nahi
Step 1 ke commands (docker cp + psql -f)
could not determine data type of parameter $1 ya column ... is of type uuid but expression is of type text
INSERT ... SELECT me parameter pe cast nahi
$1::uuid, $3::date jaisa cast lagao
Cannot set property query ... which has only a getter
validate.js ne req.query me assign kiya (Express 5)
req.valid[source] = ... wala version
Cannot read properties of undefined (reading 'query')
Route me validate(schema, "query") lagana bhool gaye
Route me validate jodo
Tareekh ek din pehle aa rahi
setTypeParser(1082, ...) nahi lagaya
db.js me wo ek line
/api/v1/students pe 404 NOT_FOUND
app.js me mount nahi kiya
8.1 ke teen app.use
Har request pe 401
Token expire (15 min) ya header nahi
Login dobara
ERR_MODULE_NOT_FOUND
Import path ya file naam galat
Naam aur .js check
Invoke-WebRequest ka FAIL bina message
Server band ya galat URL
npm run dev wala terminal dekho
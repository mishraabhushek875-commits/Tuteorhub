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
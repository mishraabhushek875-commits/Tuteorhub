-- db/migrations/001_core.sql
-- Docker ke Postgres ke pehli baar start hote hi yeh file apne aap chalti hai.

-- Extension: pgvector. Abhi use nahi hoga, par image me hai to ek baar enable kar do (Phase 7 me kaam aayega).
CREATE EXTENSION IF NOT EXISTS vector;

-- ENUM: sirf in 4 values ki ijazat. Galat role daaloge to DB hi error dega.
CREATE TYPE user_role AS ENUM ('admin', 'teacher', 'student', 'parent');

-- Tenant = ek tuition center.
CREATE TABLE tenants (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(), -- gen_random_uuid() Postgres 13+ me built-in hai
  name       TEXT NOT NULL,
  slug       TEXT NOT NULL UNIQUE,                       -- "sharma-classes": login me center ka naam, poore system me unique
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, -- tenant hata to uske users bhi
  role          user_role NOT NULL,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,                           -- code me hamesha lowercase karke daalenge
  password_hash TEXT NOT NULL,                           -- bcrypt hash, asli password kabhi nahi
  is_active     BOOLEAN NOT NULL DEFAULT true,           -- user ko delete kiye bina band karne ke liye
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email)                              -- ek center me ek email ek hi baar (alag center me wahi email chalega)
);

-- Refresh token: asli token yahan nahi, uska SHA-256 hash rakhte hain.
-- Kyun? DB leak ho jaye to bhi attacker token use nahi kar sakta (password hash jaisi soch).
CREATE TABLE refresh_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,                       -- UNIQUE ke saath index bhi ban jata hai, lookup tez
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,                                -- NULL = abhi valid; time bhara = band kar diya gaya
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index: "is user ke saare token" jaisi query tez karne ke liye (logout-all, reuse detection).
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);
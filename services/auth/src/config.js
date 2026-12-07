// src/config.js
// Idea: env variables seedha jagah-jagah process.env.X se mat padho.
// Ek file me padho, galat ho to server shuru hi mat hone do (fail fast).
import { z } from "zod"; // zod: data ka shape (schema) likhne aur check karne ki library


// Schema: har variable ka type aur default. process.env me sab kuch string hota hai.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4001),        // coerce = "4001" (string) ko number 4001 me badal do
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),               // chhota secret asaani se tod sakte hain, isliye 32+ characters
  ACCESS_TOKEN_TTL: z.string().default("15m"),  // 15m = 15 minute (jsonwebtoken ka format)
  REFRESH_TOKEN_DAYS: z.coerce.number().default(7),
});

// safeParse: error throw nahi karta, { success, data | error } wapas deta hai.
const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // .issues = galtiyon ki list. Kaunsa variable galat hai wahi dikhao.
  console.error("Invalid environment variables:", parsed.error.issues);
  process.exit(1); // 1 = error ke saath program band
}


// `export const` = doosri files `import { config } from "./config.js"` kar sakengi.
export const config = parsed.data;
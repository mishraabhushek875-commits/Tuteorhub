// src/schemas.js
import { z } from "zod";


export const uuidField = z.string().uuid();

// Email: spaces hatao, format check, phir lowercase (taaki A@x.com aur a@x.com alag na ginein).
export const emailField = z.string().trim().email().transform((v) => v.toLowerCase());
// bcrypt sirf pehle 72 bytes dekhta hai, isliye max 72.
export const passwordField = z.string().min(8).max(72);
// Slug: chhote letters, numbers aur `-`, 3 se 40 length. Regex: ^ shuru, $ ant, [..] allowed characters.
export const slugField = z.string().regex(/^[a-z0-9-]{3,40}$/, "Use 3-40 chars: a-z, 0-9, -");
export const nameField = z.string().trim().min(2).max(100);


// "2026-12-03" format. Asli tareekh hai ya nahi (jaise 31 Feb) Postgres khud check karta hai (errorHandler me 22008 => 400).
export const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

// Pagination: ?page=2&limit=20. Query string me sab string hota hai, isliye z.coerce.number().
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),   // max 100: koi limit=1000000 maang ke server na dabaye
});
// src/pagination.js
// OFFSET: page 3, limit 20 => pehli 40 rows chhodo => (3 - 1) * 20 = 40
export const offsetOf = ({ page, limit }) => (page - 1) * limit;

// Ek jaisa response shape: { data: [...], meta: { page, limit, total, totalPages } }
export const paged = (rows, total, { page, limit }) => ({
  data: rows,
  meta: { page, limit, total, totalPages: Math.ceil(total / limit) },   // Math.ceil = upar round (41 rows / 20 = 3 pages)
});
// src/middleware/errorHandler.js
import { AppError } from "../errors.js";

// Express 4 me async function ka error apne aap nahi pakadta. Yeh wrapper har rejection ko next(err) me bhejta hai.
// (fn) => (req, res, next) => ... : function lekar function lautana (closure).
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Koi route match na hua to yeh chalega.
export function notFound(req, res) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `${req.method} ${req.originalUrl} not found` } });
}

// Express ko 4 parameters dekhkar pata chalta hai ki yeh error handler hai. `next` use na ho tab bhi likhna zaroori.
export function errorHandler(err, req, res, next) {
   console.error("========== AUTH API ERROR ==========");
  console.error(err);
  console.error(err.stack);
  console.error("====================================");
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err.type === "entity.parse.failed") {  // express.json() ko kharab JSON mila
    return res.status(400).json({ error: { code: "BAD_JSON", message: "Request body is not valid JSON" } });
  }
  console.error(err);                        // asli error sirf server ke log me
  // Client ko andar ki baat mat batao (stack trace, SQL). Sirf general message.
  res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong" } });
}
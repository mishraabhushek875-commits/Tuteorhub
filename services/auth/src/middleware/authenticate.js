// src/middleware/authenticate.js
import { UnauthorizedError } from "../errors.js";
import { verifyAccessToken } from "../services/tokenService.js";

export function authenticate(req, res, next) {
  // Header aisa hota hai: Authorization: Bearer eyJhbGciOi...
  const header = req.headers.authorization ?? "";   // header nahi hai to khaali string
  const [scheme, token] = header.split(" ");         // array destructuring: ["Bearer", "eyJ..."]
  if (scheme !== "Bearer" || !token) return next(new UnauthorizedError("Missing access token"));

  try {
    const payload = verifyAccessToken(token);         // signature aur expiry yahin check hoti hai
    // req.auth: aage ke saare handlers yahin se identity padhenge. Body ya URL se kabhi nahi.
    req.auth = { userId: payload.sub, tenantId: payload.tid, role: payload.role };
    next();                                          // sab theek, agle step pe jao
  } catch {
    next(new UnauthorizedError("Invalid or expired access token"));
  }
}
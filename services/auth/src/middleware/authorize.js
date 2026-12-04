// src/middleware/authorize.js
import { ForbiddenError } from "../errors.js";

// authorize("admin", "teacher") => ek middleware jo sirf in roles ko aane deta hai.
// `...allowedRoles` (rest parameter): jitne arguments do, sab ek array me.
export const authorize = (...allowedRoles) => (req, res, next) => {
  // req.auth authenticate middleware ne lagaya tha, isliye authorize hamesha uske BAAD lagao.
  if (!req.auth || !allowedRoles.includes(req.auth.role)) {
    return next(new ForbiddenError("You do not have permission for this action"));
  }
  next();
};
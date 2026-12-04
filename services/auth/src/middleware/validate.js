// src/middleware/validate.js
import { BadRequestError } from "../errors.js";

// validate(schema) ek middleware banata hai jo req.body ko schema se check karta hai.
// Middleware = (req, res, next) function. next() = agle step pe jao.
export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    // .issues me har galti ka path aur message hota hai. `.map` = list ko dusri list me badalna.
    const details = result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return next(new BadRequestError("Validation failed", details));
  }
  req.body = result.data; // zod ne saaf kiya hua data (extra fields hata diye, types sahi kiye)
  next();
};
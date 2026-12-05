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
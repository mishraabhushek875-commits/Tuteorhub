// src/errors.js
// Idea: error ke saath HTTP status code bhi chale, taaki ek jagah (errorHandler) se sahi response jaye.
// `class X extends Y` = X, Y ki saari cheezein leta hai aur apni jodta hai (inheritance).
export class AppError extends Error {
  constructor(status, message, code = "ERROR", details = undefined) {
    super(message);          // parent (Error) ka constructor, message wahi set karta hai
    this.status = status;    // HTTP status
    this.code = code;        // machine ke padhne layak chhota naam, frontend isse pehchanega
    this.details = details;  // optional extra jaankari (jaise validation errors)
  }
}

// Chhote subclasses: status code baar-baar likhna na pade.
export class BadRequestError extends AppError {
  constructor(message = "Bad request", details) { super(400, message, "BAD_REQUEST", details); }
}
export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") { super(401, message, "UNAUTHORIZED"); } // login nahi / token galat
}
export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") { super(403, message, "FORBIDDEN"); }       // login hai par permission nahi
}
export class ConflictError extends AppError {
  constructor(message = "Conflict") { super(409, message, "CONFLICT"); }         // duplicate
}
// 404: record mila hi nahi (ya dusre center ka hai, jo hamare liye "mila hi nahi" hai).
export class NotFoundError extends AppError {
  constructor(message = "Not found") { super(404, message, "NOT_FOUND"); }
}
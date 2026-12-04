// src/services/tokenService.js
import jwt from "jsonwebtoken";
import crypto from "node:crypto"; // `node:` prefix = Node ka built-in module (npm package nahi)
import { config } from "../config.js";

// Access token: signed JWT. Signature secret se banta hai, isliye bina secret ke koi badal nahi sakta.
// Dhyan: JWT ka payload encrypted nahi, sirf signed hota hai. Isme password jaisi cheez kabhi mat daalo.
export function signAccessToken(user) {
  return jwt.sign(
    { tid: user.tenant_id, role: user.role }, // payload (claims): tenant aur role
    config.JWT_SECRET,
    { subject: user.id, expiresIn: config.ACCESS_TOKEN_TTL, algorithm: "HS256" } // subject => `sub` claim = user id
  );
}

// Galat signature ya expired ho to jwt.verify error throw karta hai. `algorithms` list zaroori hai
// taaki attacker "alg: none" jaisi chaal na chal sake.
export function verifyAccessToken(token) {
  return jwt.verify(token, config.JWT_SECRET, { algorithms: ["HS256"] });
}

// Refresh token: 48 random bytes => 96 hex characters. Andaza lagana naamumkin.
export function generateRefreshToken() {
  return crypto.randomBytes(48).toString("hex");
}

// DB me asli token nahi, uska SHA-256 hash. Random lambi value hai isliye bcrypt jaisi dheemi hashing ki zaroorat nahi.
export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
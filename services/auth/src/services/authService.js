// src/services/authService.js
import bcrypt from "bcryptjs";
import { config } from "../config.js";
import { withTransaction } from "../db.js";
import { ConflictError, UnauthorizedError } from "../errors.js";
import { tenantRepository } from "../repositories/tenantRepository.js";
import { userRepository } from "../repositories/userRepository.js";
import { refreshTokenRepository } from "../repositories/refreshTokenRepository.js";
import { signAccessToken, generateRefreshToken, hashToken } from "./tokenService.js";

const BCRYPT_COST = 12; // jitna zyada, utna dheema (aur attacker ke liye mehenga). 10-12 aam hai.

// Jab email mile hi nahi, tab bhi ek nakli compare chalate hain, taaki response ka time
// "email galat" aur "password galat" me ek jaisa rahe (timing attack se email pata na chale).
const DUMMY_HASH = bcrypt.hashSync("dummy-password", BCRYPT_COST);

// Access + refresh token banao aur refresh token ka hash DB me rakho.
async function issueTokens(user, db) {
  const accessToken = signAccessToken(user);
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(Date.now() + config.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000); // ms me
  await refreshTokenRepository.create({ userId: user.id, tokenHash: hashToken(refreshToken), expiresAt }, db);
  return { accessToken, refreshToken };
}

// Object se password_hash hata kar baaki wapas. `...rest` = bacha hua sab kuch (rest operator).
function toPublicUser(user) {
  const { password_hash, ...rest } = user; // password_hash jaan-boojhkar use nahi, bas alag kiya
  return rest;
}

export const authService = {
  // Naya tuition center + uska pehla admin, ek hi transaction me.
  async registerCenter({ centerName, slug, name, email, password }) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST); // hash transaction ke bahar: dheema kaam connection rok ke na rakho
    try {
      return await withTransaction(async (client) => {
        const tenant = await tenantRepository.create({ name: centerName, slug }, client);
        const user = await userRepository.create({ tenantId: tenant.id, role: "admin", name, email, passwordHash }, client);
        const tokens = await issueTokens(user, client);
        return { tenant, user, ...tokens };
      });
    } catch (err) {
      // 23505 = Postgres ka unique_violation. Slug pehle se kisi ne le rakha hai.
      if (err.code === "23505") throw new ConflictError("This center slug is already taken");
      throw err;
    }
  },

  async login({ centerSlug, email, password }) {
    const user = await userRepository.findForLogin(centerSlug, email);
    const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    // Teeno galtiyon ka ek hi message: attacker ko pata na chale ki email sahi tha ya nahi.
    if (!user || !passwordOk || !user.is_active) throw new UnauthorizedError("Invalid credentials");
    const tokens = await issueTokens(user);
    return { user: toPublicUser(user), ...tokens };
  },

  // Refresh token rotation + reuse detection.
  async refresh(rawToken) {
    const stored = await refreshTokenRepository.findByHash(hashToken(rawToken));
    if (!stored) throw new UnauthorizedError("Invalid refresh token");

    if (stored.revoked_at) {
      // Band kiya hua token wapas aaya => chori ka shak. Us user ke SAARE token band karo.
      // (Yeh transaction ke bahar hai, warna error throw hone pe rollback isse mita deta.)
      await refreshTokenRepository.revokeAllForUser(stored.user_id);
      throw new UnauthorizedError("Refresh token reuse detected. Please login again.");
    }
    if (new Date(stored.expires_at) < new Date()) throw new UnauthorizedError("Refresh token expired");

    const user = await userRepository.findById(stored.user_id);
    if (!user || !user.is_active) throw new UnauthorizedError("User is not active");

    return withTransaction(async (client) => {
      // Purana band karo. 0 matlab usi pal kisi aur request ne use kar liya (race condition).
      const revokedCount = await refreshTokenRepository.revoke(stored.id, client);
      if (revokedCount === 0) throw new UnauthorizedError("Refresh token already used");
      return issueTokens(user, client); // naya jodi wapas
    });
  },

  // Logout idempotent hai: token nahi mila to bhi "ho gaya" kaho.
  async logout(rawToken) {
    const stored = await refreshTokenRepository.findByHash(hashToken(rawToken));
    if (stored) await refreshTokenRepository.revoke(stored.id);
  },

  toPublicUser,
};
# Service #1: Auth Service — Revision & Interview Notes

**Files:** `authRoutes.js` → `authService.js` → `tokenService.js` → `tenantRepository.js`, `userRepository.js`, `refreshTokenRepository.js`

---

## 1. Endpoints
| Method | URL | Auth? | Kaam |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register-center` | Public | Naya tuition center + pehla admin + tokens banana |
| `POST` | `/api/v1/auth/login` | Public | Center slug + email + password se login |
| `POST` | `/api/v1/auth/refresh` | Public | Purane refresh token se naya access + refresh token lena |
| `POST` | `/api/v1/auth/logout` | Public | Refresh token ko DB me revoke karna (`204 No Content`) |
| `GET` | `/api/v1/auth/me` | `authenticate` | Logged-in user ki `req.auth` details dikhana |

---

## 2. Main Functions & Concepts (As-It-Is Yaad Rakhne Wale)

### A. Access Token (JWT) vs Refresh Token
* **Access Token (`jsonwebtoken`):**
  ```js
  jwt.sign({ tid: user.tenant_id, role: user.role }, config.JWT_SECRET, {
    subject: user.id,
    expiresIn: config.ACCESS_TOKEN_TTL, // "15m"
    algorithm: "HS256",
  });
  ```
  * **Verify:** `jwt.verify(token, config.JWT_SECRET, { algorithms: ["HS256"] })`
  * **Interview Point:** JWT **signed** hota hai, **encrypted nahi**. Koi bhi payload decode kar sakta hai, isliye password/secret kabhi mat daalo. `algorithms: ["HS256"]` likhna zaroori hai taaki `"alg": "none"` attack na ho.
* **Refresh Token (`node:crypto`):**
  ```js
  crypto.randomBytes(48).toString("hex") // 96-char random string
  crypto.createHash("sha256").update(token).digest("hex") // DB me sirf hash save
  ```
  * **Interview Point:** DB me asli refresh token nahi, uska **SHA-256 hash** rakhte hain. Agar DB leak ho jaye to attacker token use nahi kar payega.

### B. Password Hashing (`bcryptjs`) & Timing Attack Protection
```js
const BCRYPT_COST = 12;
const DUMMY_HASH = bcrypt.hashSync("dummy-password", BCRYPT_COST);

const passwordOk = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
```
* **Concept:** Agar email galat ho tab bhi `DUMMY_HASH` se `bcrypt.compare` chalate hain taaki "email galat" aur "password galat" dono me response time barabar rahe (**Timing Attack** se bachav).
* **Rule:** `bcrypt.hash()` ko hamesha `withTransaction(...)` ke **bahar** rakho — slow CPU kaam DB connection ko rok kar nahi rakhta.

### C. Refresh Token Rotation + Reuse Detection
1. Har `/refresh` par purana token `revoke` hota hai aur naya pair milta hai.
2. Agar koi **pehle se revoked** token dobara bheje (`stored.revoked_at` set hai), to `revokeAllForUser(stored.user_id)` chala kar saare sessions band kar dete hain (chori pakadne ke liye).
3. **Race Condition Check:** `UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL` — agar 2 parallel requests aayein to sirf 1 ko `rowCount = 1` milega, doosri ko `0` (`401`).

### D. `toPublicUser` (Rest Operator)
```js
function toPublicUser(user) {
  const { password_hash, ...rest } = user;
  return rest;
}
```
Response me kabhi `password_hash` mat bhejo.

---

## 3. Interview Quick Questions
1. **Q: Access token aur Refresh token dono kyun rakhte hain?**
   * **A:** Access token stateless aur fast hota hai (15 min), har request pe DB hit nahi hota. Refresh token long-lived (7 days) hota hai aur DB me store hota hai, jisse hum logout ya token theft par user ko turant block kar sakte hain.
2. **Q: `registerCenter` me `withTransaction` kyun use kiya?**
   * **A:** Kyunki `tenants`, `users`, aur `refresh_tokens` 3 tables me write ho raha hai. Ek bhi fail hua to sab rollback ho jaye, aadha data na bache.
3. **Q: `logout` idempotent kyun hota hai?**
   * **A:** Agar token pehle se revoked hai ya nahi mila, tab bhi `204` dete hain kyunki client ka goal ("logged out rehna") poora ho chuka hai.

# Service #4: Fees & Payments (Idempotency & Locking) — Revision & Interview Notes

**Files:** `feeRoutes.js`, `feeService.js`, `feeRepository.js`

---

## 1. Endpoints
| Method | URL | Roles Allowed | Kaam |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/fees` | `admin` | Student ke liye fee record banana |
| `GET` | `/api/v1/students/:studentId/fees?status=pending` | Object-level check | Student ki fees list (`is_overdue` ke saath) |
| `POST` | `/api/v1/fees/:feeId/pay` | `admin`, `parent` | Fee pay karna (`Idempotency-Key` header zaroori) |

---

## 2. Main Functions & Concepts (As-It-Is Yaad Rakhne Wale)

### A. Money Always in Integer (`amountPaise`)
* **Rule:** Paisa/currency kabhi `float`/`decimal` me store ya calculate mat karo (`0.1 + 0.2 !== 0.3`). Hamesha chhoti unit (paise / cents) me **integer** rakho: ₹500 = `50000` paise.
* **Rule:** Payment ka amount hamesha **database (`fee.amount_paise`)** se lo, client ke request body se kabhi nahi!

### B. Idempotency (`Idempotency-Key` Header)
```js
const key = req.get("Idempotency-Key");
if (!key || key.length < 8 || key.length > 100) {
  throw new BadRequestError("Idempotency-Key header (8 to 100 characters) is required");
}
```
* **Kaise kaam karta hai?**
  1. Agar same `Idempotency-Key` pehli baar aayi → payment create karo, fee ko `paid` mark karo, `201 Created` bhejo.
  2. Agar wahi key **dobara** aayi (network retry / double click):
     * Same `feeId` ke liye → `200 OK` + `Idempotent-Replay: true` header + **purana payment** wapas (dobara charge nahi).
     * Different `feeId` ke liye → `409 ConflictError`.
* **Order zaroori hai:** Idempotency check hamesha `fee.status === "paid"` check ke **pehle** aata hai, warna retry karne par `"already paid"` error mil jata!

### C. Pessimistic Row Locking (`SELECT ... FOR UPDATE`)
```sql
SELECT id, student_id, amount_paise, status
FROM fees WHERE id = $1 AND tenant_id = $2
FOR UPDATE
```
* **Kaise kaam karta hai?** `withTransaction` ke andar `FOR UPDATE` us fee row ko lock kar deta hai. Agar 2 parallel requests ek hi fee pay karne aayein, to doosri request DB par wait karegi jab tak pehli commit na ho jaye — **double payment impossible** ho jati hai!
* **Rule:** `FOR UPDATE` hamesha `withTransaction` (`client`) ke andar hi chalana chahiye.

### D. Timezone-Safe Overdue Calculation
```sql
(status = 'pending' AND due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date) AS is_overdue
```
Cloud/Docker servers UTC me chalte hain. `AT TIME ZONE 'Asia/Kolkata'` se India ki sahi tareekh milti hai.

---

## 3. Interview Quick Questions
1. **Q: Payment API me double-click ya network retry se double charge kaise rokte hain?**
   * **A:** `Idempotency-Key` header + DB unique constraint `(tenant_id, idempotency_key)` + `withTransaction` ke andar `SELECT ... FOR UPDATE` row lock use karke.
2. **Q: `FOR UPDATE` transaction ke bahar kyun kaam nahi karta?**
   * **A:** Lock sirf current transaction ke commit/rollback hone tak rehta hai. Bina transaction ke har query turant auto-commit ho jati hai aur lock usi pal chhoot jata hai.
3. **Q: `201` vs `200` on `/pay`?**
   * **A:** Pehli baar naya payment resource bana to `201 Created`; idempotent replay par purana hi resource wapas diya to `200 OK` + `Idempotent-Replay: true`.

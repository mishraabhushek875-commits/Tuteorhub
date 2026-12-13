# Service #2: Users, Students & Access Control — Revision & Interview Notes

**Files:** `userRoutes.js`, `userService.js`, `studentRoutes.js`, `studentService.js`, `accessService.js`, `studentRepository.js`

---

## 1. Endpoints
| Method | URL | Roles Allowed | Kaam |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/users` | `admin` | Naya `teacher`, `student`, ya `parent` banana |
| `GET` | `/api/v1/students` | `admin`, `teacher` | Paginated students list (teacher ko sirf apne) |
| `GET` | `/api/v1/students/me` | `student` | Student ki apni profile |
| `GET` | `/api/v1/students/my-children` | `parent` | Parent ke linked bachchon ki list |
| `GET` | `/api/v1/students/:studentId` | Any (Object-level check) | Ek student ki detail |
| `POST` | `/api/v1/students/:studentId/parents` | `admin` | Parent ko student se link karna |

---

## 2. Main Functions & Concepts (As-It-Is Yaad Rakhne Wale)

### A. Route Ordering Rule (Express)
```js
router.get("/me", ...);           // PEHLE
router.get("/my-children", ...);  // PEHLE
router.get("/:studentId", ...);   // BAAD ME
```
* **Kyun?** Express upar se neeche match karta hai. Agar `/:studentId` upar hota, to `/students/me` me `"me"` ko `studentId` samajh leta!

### B. RBAC (`authorize`) vs Object-Level Authorization (`accessService`)
* **RBAC (`authorize("parent")`):** Sirf check karta hai ki user ka role `"parent"` hai ya nahi.
* **Object-Level (`accessService.assertCanViewStudent(auth, studentId)`):** Check karta hai ki kya yeh user **is specific student** ko dekh sakta hai:
  * `admin` → apne center ke sab students
  * `student` → sirf apna (`student.user_id === auth.userId`)
  * `parent` → sirf apne linked bachche (`isParentOf`)
  * `teacher` → sirf apne batch ke students (`teachesStudent`)
* **Multi-Tenant Isolation:** Pehle `findById(auth.tenantId, studentId)` chalta hai. Dusre center ka student ho to `404 Not Found` aata hai (`403` nahi), taaki pata na chale ki doosre center me wo ID exist karti hai.

### C. `Promise.all` for Parallel DB Queries (Pagination)
```js
const [rows, total] = await Promise.all([
  studentRepository.list({ tenantId: auth.tenantId, teacherId, limit: pg.limit, offset: offsetOf(pg) }),
  studentRepository.count({ tenantId: auth.tenantId, teacherId }),
]);
return paged(rows, total, pg);
```
* **Formula:** `offset = (page - 1) * limit` | `totalPages = Math.ceil(total / limit)`.
* **SQL Tie-Breaker:** `ORDER BY u.name, s.id` — Same naam wale students page badalne par idhar-udhar jump nahi karte.

### D. Optional Filter Trick in SQL (`$2::uuid IS NULL`)
```sql
WHERE s.tenant_id = $1
  AND ($2::uuid IS NULL OR EXISTS (...))
```
Admin ke liye `teacherId = null` bhejte hain to saare students milte hain; teacher ke liye `auth.userId` bhejte hain to sirf uske batch ke students.

### E. Idempotent Link (`ON CONFLICT DO NOTHING`)
```sql
INSERT INTO parent_student_link (parent_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING
```
Agar link pehle se bana hai, to duplicate error nahi aata.

---

## 3. Interview Quick Questions
1. **Q: `req.auth.tenantId` kyun use karte hain, `req.body.tenantId` kyun nahi?**
   * **A:** `req.body` client bhejta hai aur use koi bhi badal sakta hai (IDOR attack). `req.auth` verified JWT token se server par set hota hai.
2. **Q: Pagination me `ORDER BY name, id` me `id` kyun lagate hain?**
   * **A:** Deterministic ordering ke liye — agar multiple rows ka `name` same ho, to bina unique tie-breaker (`id`) ke pages me duplicate ya missing rows aa sakti hain.

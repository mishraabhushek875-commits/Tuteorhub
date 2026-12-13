# Service #3: Batches & Attendance — Revision & Interview Notes

**Files:** `batchRoutes.js`, `batchService.js`, `batchRepository.js`, `attendanceRoutes.js`, `attendanceService.js`, `attendanceRepository.js`

---

## 1. Endpoints
| Method | URL | Roles Allowed | Kaam |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/batches` | `admin`, `teacher` | Naya batch banana |
| `GET` | `/api/v1/batches` | `admin`, `teacher` | Batches ki list (pagination) |
| `POST` | `/api/v1/batches/:batchId/students` | `admin`, `teacher` | Batch me bulk students add karna (max 200) |
| `GET` | `/api/v1/batches/:batchId/students` | `admin`, `teacher` | Batch ke students dekhna |
| `POST` | `/api/v1/batches/:batchId/attendance` | `admin`, `teacher` | Poori class ki attendance mark/update karna |
| `GET` | `/api/v1/batches/:batchId/attendance?date=YYYY-MM-DD` | `admin`, `teacher` | Kisi date ki attendance list dekhna |
| `GET` | `/api/v1/students/:studentId/attendance?from=...&to=...` | Object-level check | Student ki attendance history + percentage |

---

## 2. Main Functions & Concepts (As-It-Is Yaad Rakhne Wale)

### A. `Set` se Duplicates Hatana & Check Karna
```js
const unique = [...new Set(studentIds)]; // duplicates hatao

if (new Set(studentIds).size !== studentIds.length) {
  throw new BadRequestError("Duplicate studentId in records");
}
```
Interview me array deduplication ke liye `new Set(arr)` sabse clean aur fast tareeka hai.

### B. Bulk Operations in SQL (`ANY` aur `unnest`) — Loop Nahi!
* **Check multiple IDs in 1 query (`ANY`):**
  ```sql
  SELECT count(*)::int AS n FROM students WHERE tenant_id = $1 AND id = ANY($2::uuid[])
  ```
* **Bulk Insert from SELECT (`ON CONFLICT DO NOTHING`):**
  ```sql
  INSERT INTO batch_students (batch_id, student_id)
  SELECT $1::uuid, s.id FROM students s
  WHERE s.tenant_id = $2 AND s.id = ANY($3::uuid[])
  ON CONFLICT DO NOTHING
  ```
* **Bulk Upsert Attendance (`unnest` + `ON CONFLICT DO UPDATE`):**
  ```sql
  INSERT INTO attendance (tenant_id, batch_id, student_id, att_date, status, marked_by)
  SELECT $1::uuid, $2::uuid, x.student_id, $3::date, x.status::attendance_status, $4::uuid
  FROM unnest($5::uuid[], $6::text[]) AS x(student_id, status)
  ON CONFLICT (batch_id, student_id, att_date)
  DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by, updated_at = now()
  ```
  * **`unnest`:** Do parallel arrays ko jod kar ek table banata hai.
  * **`EXCLUDED`:** Nayi row jo insert hone wali thi uski values. Isse re-submit karne par attendance overwrite/update ho jati hai bina error ke.
  * **Atomicity:** Ek single SQL statement apne aap me atomic hoti hai (ya sab save, ya kuch nahi).

### C. `LEFT JOIN` vs `INNER JOIN` (`listForBatchDate`)
```sql
FROM batch_students bs
JOIN students s ON s.id = bs.student_id
JOIN users u ON u.id = s.user_id
LEFT JOIN attendance a
  ON a.batch_id = bs.batch_id AND a.student_id = bs.student_id AND a.att_date = $2::date
```
* `LEFT JOIN` isliye lagaya hai taaki jin students ki attendance us din abhi **nahi lagi**, wo bhi list me `status: null` ke saath dikhein.

### D. Conditional Counting (`FILTER (WHERE ...)`)
```sql
SELECT count(*)::int AS total,
       count(*) FILTER (WHERE status = 'present')::int AS present,
       count(*) FILTER (WHERE status = 'absent')::int  AS absent,
       count(*) FILTER (WHERE status = 'late')::int    AS late
FROM attendance
```
4 alag queries ki jagah ek hi table scan me saare counts mil jate hain.

---

## 3. Interview Quick Questions
1. **Q: Loop me `await db.query(...)` kyun nahi chalate?**
   * **A:** N+1 / round-trip problem hoti hai — 100 students ke liye 100 network calls DB ko slow aur pool ko block kar dengi. `ANY(...)` ya `unnest(...)` se 1 query me kaam hota hai.
2. **Q: Percentage nikalte waqt `summary.total === 0 ? null : ...` kyun likha?**
   * **A:** Divide-by-zero se `NaN` aata hai. `0` attendance par `null` bhejna clean API design hai.

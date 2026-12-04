TutorHub: Phase 1 Notes (Docker, Postgres, Auth, RBAC)

Yeh notes isliye hain ki agar tum kabhi yeh project bhool jao, to sirf yeh file padhkar wapas samajh sako ki kya bana, kyu bana, kaise chalta hai, aur interview me kya bolna hai. Har concept ka format yahi hai: Kya hai → Kyu chahiye → Humare project me kahan → Syntax → Interview line.

Kaise padho: pehle section 0 aur 1 (naksha), phir 2 (concepts), phir 3 (har file kyu bani), phir 4 (flows), aur interview se pehle 7 aur 8.

Table of Contents
Phase 1 me kya bana (ek nazar me)
Ek request ka poora safar
Concepts (detail me)
Har file kyu bani (file by file)
End-to-end flows (register, login, protected route, RBAC, refresh)
Commands cheat sheet (Docker, psql, PowerShell, npm)
Debugging playbook (jo humare saath hua)
Interview Q&A
Bina dekhe likho (self-test)
Phase 1 ki kamiyan (jo aage aayengi)
0. Phase 1 me kya bana (ek nazar me)
Cheez	Kya hai	Kyu
Docker Compose	Ek command se Postgres aur Redis	Har machine pe same environment, install ki jhanjhat nahi
Migration 001_core.sql	tenants, users, refresh_tokens tables	Schema ko versioned file me rakhna
Auth service (Node + Express)	Register, login, refresh, logout, role check	Poore system ka darwaza: pehchaan aur ijazat
Layered code	route → service → repository	Har file ka ek kaam, test aur badlav aasaan
JWT access token + refresh token	15 min aur 7 din ka jodi	Stateless verify + revoke karne ki taaqat
RBAC	authorize("admin") jaisa middleware	Role ke hisaab se kaun kya kar sakta hai
Multi-tenancy ki neev	tenant_id + slug + token me tid	Ek hi system me kai tuition centers, data alag
Final folder structure
text
tutorhub/                              (tumhare laptop pe: D:\Tution-managemtn-hub)
  docker-compose.yml                   Postgres + Redis
  .env                                 secrets (git me NAHI)
  .env.example                         bina secret ka namuna (git me)
  .gitignore                           node_modules/ aur .env
  db/
    migrations/
      001_core.sql                     tables (container ke pehli baar start pe chalti hai)
  services/
    auth/
      package.json                     "type": "module", scripts, dependencies
      src/
        server.js                      port pe sunna + graceful shutdown
        app.js                         express app ki banawat
        config.js                      env padhna + validate
        db.js                          Pool + withTransaction
        errors.js                      AppError aur subclasses
        schemas.js                     email/password/slug ke common zod tukde
        middleware/
          authenticate.js              token se pehchaan (401)
          authorize.js                 role check (403) = RBAC
          validate.js                  body ka shape check (400)
          errorHandler.js              asyncHandler + notFound + errorHandler
        repositories/                  SIRF SQL
          tenantRepository.js
          userRepository.js
          refreshTokenRepository.js
        services/                      business rules
          tokenService.js              JWT aur refresh token banana/check
          authService.js               register, login, refresh, logout
          userService.js               admin ka user banana
        routes/                        URL ko service se jodna
          authRoutes.js
          userRoutes.js
Final ports (jo humare laptop pe kaam kar rahe hain)
Service	Laptop ka port	Container ka port	Note
Postgres	5544	5432	5432/5433 pe pehle se kuch aur tha, isliye naya port
Redis	6379	6379	Compose me galti se 6378:6378 likha tha, 6379:6379 hona chahiye
Auth API	4001	(Docker me nahi, seedha Node)	

ports: "5544:5432" ka matlab: "laptop ka port : container ke andar ka port". Sirf pehla number badalta hai, colon ke baad wala Postgres ka asli port hai.

DATABASE_URL=postgres://tutorhub:tutorhub_dev_pw@localhost:5544/tutorhub

1. Ek request ka poora safar
Protected route ka flow (jaise POST /api/v1/users)
text
 Client (Postman / PowerShell / baad me Next.js)
   |  POST /api/v1/users
   |  Header: Authorization: Bearer <accessToken>
   |  Body:   { role, name, email, password }
   v
 [helmet]            security headers lagata hai
 [cors]              doosre origin se call ki ijazat
 [express.json]      body ko JS object banata hai (req.body)
   v
 [authenticate]      token verify -> req.auth = { userId, tenantId, role }     (fail = 401)
   v
 [authorize("admin")]  req.auth.role admin hai?                                (fail = 403)
   v
 [validate(schema)]  body ka shape zod se check                                (fail = 400)
   v
 [asyncHandler(handler)]
   v
 Route handler   -> userService.createUser({ ...body, tenantId: req.auth.tenantId })
   v
 Service         -> bcrypt hash, business rule, unique error ko 409 me badalna
   v
 Repository      -> SQL: INSERT ... RETURNING ...    (pg Pool -> Postgres)
   v
 Response 201 { user }

 Kahin bhi error aaya -> next(err) -> [errorHandler] -> sahi status + JSON
Layer ka niyam (sabse zaroori)
Layer	Folder	Ek kaam	Kya NAHI karta
Route	routes/	URL + middleware + service ko jodna	Business rule, SQL
Middleware	middleware/	Har request pe common check	Business rule
Service	services/	Business rule (password check, rotation)	SQL, req/res
Repository	repositories/	Sirf SQL	Business rule

Neeche wali layer upar wali ko nahi jaanti: repository ko pata nahi ki HTTP kya hota hai, service ko pata nahi ki SQL kaise likhte hain.

2. Concepts (detail me)
2.1 Docker aur Docker Compose

Kya hai: Docker kisi software (jaise Postgres) ko ek dabbe (container) me chalata hai jisme uski saari zaroorat pehle se bhari hoti hai. Tumhare laptop pe Postgres install nahi karna padta.

Teen shabd jo alag-alag hain:

Shabd	Matlab	Udaharan
Image	Taiyar template (sirf padhne layak)	pgvector/pgvector:pg16
Container	Image ka chalta hua roop	tutorhub-postgres
Volume	Container ke bahar rakha data, container hatne pe bhi bachta hai	pgdata

Analogy: image = recipe, container = banaya hua khana, volume = fridge jisme bacha hua khana rehta hai.

Compose kyu: Ek file (docker-compose.yml) me likh do ki kaunse containers chahiye, phir docker compose up -d se sab ek saath. Bina compose ke har container ke liye lambi docker run ... command likhni padti.

Humari compose ke important hisse:

yaml
services:
  postgres:
    image: pgvector/pgvector:pg16          # Postgres 16 + pgvector extension
    environment:
      POSTGRES_USER: tutorhub              # pehli baar start pe yeh user banta hai
      POSTGRES_PASSWORD: tutorhub_dev_pw   # yeh password SIRF pehli baar lagta hai
      POSTGRES_DB: tutorhub
    ports:
      - "5544:5432"                        # laptop:container
    volumes:
      - pgdata:/var/lib/postgresql/data              # data bachane ke liye
      - ./db/migrations:/docker-entrypoint-initdb.d:ro   # pehli baar start pe .sql chalti hain
    healthcheck:                           # "DB sach me taiyar hai?" ka test
      test: ["CMD-SHELL", "pg_isready -U tutorhub -d tutorhub"]
volumes:
  pgdata:

Teen gotchas (humne inhi se maar khayi):

POSTGRES_PASSWORD aur docker-entrypoint-initdb.d ki SQL files sirf tab chalti hain jab data volume khaali ho. Baad me compose me password ya SQL badlo to kuch nahi badlega. Fix: docker compose down -v (-v volume mita deta hai) phir up -d. Local test data jayega.
docker compose down containers hata deta hai par volume rakhta hai. down -v volume bhi hata deta hai.
Agar port pe kuch aur baitha hai, to container start hi nahi hota ya tum galat server se baat karte ho.

Healthcheck kyu: Up hona kaafi nahi hai, Postgres process chal raha ho par abhi connections na le raha ho. healthy matlab sach me taiyar.

Interview line: "Docker se dev aur production ka environment ek jaisa rehta hai. Image immutable template hai, container uska chalta roop, aur state ko volume me rakhte hain, container me nahi."

2.2 PostgreSQL ke concepts jo humne use kiye
Concept	Kya hai	Humare code me
UUID primary key	128-bit random id, guess karna mushkil, alag servers pe bhi banta hai	id UUID PRIMARY KEY DEFAULT gen_random_uuid()
ENUM	Fixed values ki list	user_role ('admin','teacher','student','parent')
NOT NULL	Khaali nahi chhod sakte	name TEXT NOT NULL
UNIQUE	Duplicate nahi	slug TEXT NOT NULL UNIQUE
Composite UNIQUE	Jodi unique	UNIQUE (tenant_id, email)
Foreign key REFERENCES	Dusre table ki row se jodna	tenant_id UUID REFERENCES tenants(id)
ON DELETE CASCADE	Parent hatao to bachche bhi hat jayein	tenant hata to users bhi
DEFAULT now()	Value na do to abhi ka time	created_at TIMESTAMPTZ DEFAULT now()
TIMESTAMPTZ	Time zone ke saath time (hamesha yahi use karo)	expires_at, revoked_at
INDEX	Dhundhne ko tez karta hai (kitab ki index jaisa)	idx_refresh_tokens_user
RETURNING	INSERT/UPDATE ke turant baad row wapas	INSERT ... RETURNING id, name
Extension	Postgres me extra feature	CREATE EXTENSION vector (pgvector, Phase 7)

Composite unique ka matlab (bahut poochha jata hai): UNIQUE (tenant_id, email) ka matlab ek hi center me ek email do baar nahi, par alag centers me wahi email chal sakta hai. Isiliye login me centerSlug bhi chahiye: email akela user ko pehchanta hi nahi.

UNIQUE ke saath index free me banta hai. token_hash UNIQUE se lookup tez bhi hota hai aur duplicate bhi nahi hota.

Migration kya hai: schema ko version-wise file me rakhna (001_core.sql, phir 002_academic.sql...). Fayda: har developer aur server pe same schema, aur history dikhti hai. Abhi hum Docker ke initdb.d se chala rahe hain (simple). Baad me asli migration tool (jaise node-pg-migrate) laga sakte hain.

Refresh token table ka design:

sql
CREATE TABLE refresh_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,      -- asli token nahi, uska hash
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,               -- NULL = valid, bhara = band
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

revoked_at me row delete nahi karte, time bhar dete hain, taaki baad me pata chale ki "band kiya hua token dobara aaya" (reuse detection).

2.3 Environment variables aur config

Kya hai: secrets (DB password, JWT secret) code me nahi likhte, alag .env file me rakhte hain jo git me nahi jaati.

Humne kya kiya:

.env me KEY=value (beech me space nahi).
node --env-file=../../.env src/server.js: Node 20.6+ khud .env padhta hai, dotenv library nahi chahiye.
config.js me zod se sab validate kiya. Fail fast: kuch galat ho to server shuru hi nahi hota, chalte-chalte bug se behtar.
js
const envSchema = z.object({
  PORT: z.coerce.number().default(4001),   // coerce: "4001" (string) -> 4001 (number)
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),          // chhota secret tod sakte hain
});
const parsed = envSchema.safeParse(process.env);   // error throw nahi karta
if (!parsed.success) { console.error(parsed.error.issues); process.exit(1); }
export const config = parsed.data;

Yaad rakho: .env badalne pe npm run dev ko restart karo. --watch sirf code files dekhta hai.

Interview line: "Secrets git me nahi, local me .env, production me AWS Secrets Manager ya SSM Parameter Store. Config startup pe validate hota hai taaki galat config pe service chale hi nahi."

2.4 JavaScript / Node syntax (jo is project me baar-baar aaya)
Syntax	Matlab	Humare code se udaharan
const	Dobara assign nahi ho sakta (default yahi)	const router = Router();
import x from "y"	Default export lena	import express from "express"
import { a } from "y"	Naam wala export lena	import { Router } from "express"
export const x / export default x	Dusri file ko dena	export const pool = ...
.js extension	ES module me import me .js likhna zaroori	from "./db.js"
Arrow function	Chhota function	(a, b) => a + b
async / await	Intezaar karke agla step	const user = await repo.findById(id)
Destructuring	Object/array se seedha variable	const { rows } = await db.query(...)
Spread ...obj	Object ke fields copy karna	{ ...req.body, tenantId }
Rest ...args	Bache hue arguments ek array me	authorize(...allowedRoles)
Template literal	Backtick me variable	`listening on :${PORT}`
??	Left null/undefined ho to right	rows[0] ?? null
Default parameter	Argument na mile to yeh value	async create(data, db = pool)
Closure	Function jo bahar ke variable yaad rakhe	validate(schema) ek function lautata hai jo schema yaad rakhta hai
Higher-order function	Function jo function leta/deta hai	asyncHandler(fn), withTransaction(fn)
try / catch / finally	Error pakadna, aur hamesha chalne wala hissa	withTransaction me
new Error / class extends	Apni error class	class AppError extends Error

async/await ka flow (samajhne layak):

js
// await ke bina: query abhi chali bhi nahi, tum result maang rahe ho (Promise milega)
// await ke saath: JS yahan ruk kar result aane ka intezaar karta hai, baaki server ruka nahi rehta
async function getUser(id) {
  const { rows } = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
  return rows[0] ?? null;
}

await sirf async function ke andar chalta hai.

Destructuring ke 3 roop:

js
const { rows } = result;             // object se naam se
const [scheme, token] = header.split(" ");   // array se position se
const { password_hash, ...rest } = user;     // ek field alag, baaki rest me

Closure ka udaharan (middleware factory):

js
const authorize = (...allowedRoles) => (req, res, next) => { ... };
//                 ^ pehla function roles yaad rakhta hai
//                                      ^ doosra function Express har request pe chalata hai
app.post("/", authorize("admin"), handler);   // authorize("admin") ek taiyar middleware deta hai
2.5 Express: middleware, next(), error handler

Middleware kya hai: ek function (req, res, next) jo request ke raaste me beech me baithta hai. Ya to res bhej kar request khatam karta hai, ya next() bolkar agle ko jaane deta hai.

text
request -> m1 -> m2 -> m3 -> handler -> response
              (next())(next())

Order matter karta hai. authenticate ke baad hi authorize, kyunki authorize ko req.auth chahiye jo authenticate lagata hai.

next(err) ka matlab: error ko seedha errorHandler tak bhejo (beech ke saare normal middleware chhod ke).

Error handler pehchana kaise jata hai: Express ko function me 4 parameters dikhte hain (err, req, res, next). next use na ho tab bhi likhna zaroori hai. Yeh sabse aakhir me lagta hai.

Router(): chhota alag mini-app. Routes ek file me bana kar app.use("/api/v1/auth", authRoutes) se prefix ke neeche laga dete hain.

asyncHandler kyu bana: Express 4 me async handler ka error apne aap next tak nahi jaata. Wrapper har rejection ko .catch(next) se bhej deta hai.

js
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

Dhyan se (tumhare stack trace se pata chala): tumhare error me node_modules\router\... dikha, yaani tumhare pass Express 5 install hua hai. Express 5 async errors khud next tak bhej deta hai, to asyncHandler ab zaroori nahi hai par rakhne me koi nuksaan nahi (Express 4 aur 5 dono me chalega).

HTTP status codes:

Code	Matlab	Humare code me kab
200	OK	login, refresh, me
201	Created	register, user create
204	No Content	logout
400	Bad request	zod validation fail, kharab JSON
401	Pehchaan nahi hui	token nahi/galat/expire, galat password
403	Pehchaan hui par ijazat nahi	teacher ne user banane ki koshish ki
404	Nahi mila	koi route match nahi
409	Conflict (duplicate)	slug/email pehle se hai
429	Bahut requests	Phase 3 (rate limit)
500	Server ki galti	koi unexpected error
2.6 Zod: validation

Kyu: Client kuch bhi bhej sakta hai (galat type, extra field, khaali). Server pe har input check karna padta hai, frontend ki validation pe bharosa nahi.

js
const registerSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{3,40}$/),            // regex = pattern
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(8).max(72),                    // bcrypt ki 72 byte limit
});
const result = registerSchema.safeParse(req.body);        // { success, data | error }
safeParse error throw nahi karta, { success: false, error } deta hai. parse throw karta hai.
.issues me har galti ka path aur message hota hai.
Zod unknown fields hata deta hai (result.data me nahi aate). Isse koi tenantId ya role: "admin" body me chhupakar nahi bhej sakta.
.transform data badalta hai (email lowercase).
z.coerce.number() string ko number banata hai (env ke liye).
2.7 Layered architecture, Repository pattern, SOLID

Repository pattern: DB ka kaam (SQL) ek jagah. Service sirf userRepository.findById(id) bolti hai, SQL kaisa hai use nahi pata.

js
export const userRepository = {
  async findById(id, db = pool) {
    const { rows } = await db.query("SELECT ... FROM users WHERE id = $1", [id]);
    return rows[0] ?? null;
  },
};

db = pool ka trick (important): har repository function ek optional db leta hai. Normal me pool use hota hai. Transaction me caller apna client deta hai, to wahi connection transaction ke andar kaam karta hai. Isse repository transaction-friendly ban jata hai bina uski logic badle.

Fayde: (1) SQL ek jagah, (2) test me repository ko nakli (mock) se badal sakte hain, (3) DB badle to sirf repository badlega.
Nuksaan: chhote project me extra files lagti hain.

SOLID, humare code ke saath:

Letter	Matlab	Humare code me
S: Single Responsibility	Ek file/class ka ek kaam	authorize sirf role dekhta hai, validate sirf shape
O: Open/Closed	Badhao bina purana tode	Naya role ya route jodo, purana code chhue bina
L: Liskov	Subclass parent ki jagah chal sake	ForbiddenError ko AppError ki jagah handle kar sakte hain
I: Interface Segregation	Chhote focused interface	Teen alag repositories, ek bada nahi
D: Dependency Inversion	Upar wali layer detail pe nahi, abstraction pe	Service SQL nahi jaanti, repository ke through baat karti hai

Dhyan: humne asli interface/DI container nahi banaya, sirf idea use kiya (default parameter db = pool). Interview me ise "lightweight DI" bol sakte ho.

Custom error classes kyu:

js
class AppError extends Error {
  constructor(status, message, code, details) {
    super(message); this.status = status; this.code = code; this.details = details;
  }
}
class ForbiddenError extends AppError { constructor(m = "Forbidden") { super(403, m, "FORBIDDEN"); } }

Service throw new ForbiddenError() karti hai, status code kahin aur nahi likhna padta, errorHandler ek jagah se sahi JSON bhej deta hai. Operational error (user ki galti, 4xx) aur bug (500) ko alag handle karte hain: bug ka detail client ko nahi dikhate.

2.8 Authentication aur Authorization
	Authentication (AuthN)	Authorization (AuthZ)
Sawaal	"Tum kaun ho?"	"Tumhe yeh karne ki ijazat hai?"
Kaise	Password, token	Role, permission, ownership
Fail hone pe	401	403
Humare code me	authenticate middleware	authorize middleware

Dono alag layer hain. Pehle pehchan, phir ijazat. Dono ek hi function me mat milao.

2.9 Password hashing (bcrypt)

Kya hai: password ko ek taraf ka (wapas na ho sakne wala) hash banakar rakhna. Login pe naya password hash karke purane se compare karte hain, kabhi decrypt nahi.

Kyu SHA-256 nahi: SHA-256 bahut tez hai, attacker lakhon guess per second laga sakta hai. bcrypt jaan-boojhkar dheema hai.

bcrypt ki 3 khaas baatein:

Salt: har hash me alag random namak shamil hota hai, isliye do users ka ek jaisa password ka hash alag aata hai (rainbow table nahi chalti). Salt hash string ke andar hi hota hai ($2a$12$<salt><hash>), alag column nahi chahiye.
Cost factor (12): 2^12 rounds. Jitna zyada, utna dheema. Computer tez hone par cost badha sakte ho.
72 byte limit: bcrypt sirf pehle 72 bytes dekhta hai, isliye humne password.max(72) lagaya.
js
const hash = await bcrypt.hash(password, 12);          // register me
const ok   = await bcrypt.compare(password, hash);     // login me

bcryptjs kyu, bcrypt kyu nahi: bcryptjs pure JavaScript hai. bcrypt ko C++ compile karna padta hai aur Windows pe wahi sabse zyada install errors deta hai. bcryptjs thoda dheema hai par is scale pe farak nahi padta.

Transaction ke bahar hash: hashing dheemi (~200-300 ms) hai. Hamne use transaction ke bahar kiya, taaki DB connection itni der rok ke na rakhein.

2.10 JWT (JSON Web Token)

Format: teen hisse, . se jude, base64url me:

text
eyJhbGciOiJIUzI1NiJ9 . eyJzdWIiOiI5MzZi... . kQ7xA...
     HEADER                  PAYLOAD             SIGNATURE
 {alg:"HS256",typ:"JWT"}  {sub, tid, role, iat, exp}   HMAC(header.payload, secret)

Sabse zaroori baat: payload encrypted nahi, sirf encoded hai. Koi bhi use padh sakta hai (jwt.io pe daalke dekho). Isliye password ya koi secret payload me kabhi nahi. Signature sirf yeh pakadta hai ki kisi ne badla nahi.

Humare token ke claims:

Claim	Matlab	Kaha se
sub (subject)	User ka id	subject: user.id
tid	Tenant (center) ka id	humara custom claim
role	admin/teacher/student/parent	humara custom claim
iat	Kab bana	jsonwebtoken khud
exp	Kab expire	expiresIn: "15m"

Verify kaise hota hai: server header+payload ko secret se dobara sign karta hai, signature match hua to token asli, phir exp check. DB gaye bina verify ho jata hai. Isi ko stateless kehte hain.

HS256 vs RS256:

	HS256	RS256
Key	Ek shared secret	Private key (sign) + public key (verify)
Verify kaun kar sakta hai	Jiske paas secret hai (wo sign bhi kar sakta hai)	Koi bhi public key se, sign nahi kar sakta
Kab	Ek hi service	Kai microservices (sirf auth service sign kare)

Abhi hum HS256 use kar rahe hain. Jab gateway aur kai services aayengi to RS256 behtar hoga (interview ka achha point).

algorithms: ["HS256"] kyu likha verify me: warna attacker alg: none ya doosra algorithm bata kar chal chala sakta hai. Allowed list fix rakho.

Kamzori: JWT expire hone se pehle wapas nahi liya ja sakta. Isliye access token chhota (15 min) rakhte hain.

2.11 Access token + Refresh token + Rotation + Reuse detection

Do token kyu:

	Access token	Refresh token
Kya hai	JWT (signed)	Lambi random string (JWT nahi)
Umar	15 min	7 din
Kaam	Har API call me bhejna	Sirf naya access token lene ke liye
DB me	Nahi	Haan, hash
Chori ho to	15 min me khatam	Rotation se pakda jata hai

Problem jo ye solve karta hai: lamba token aasaan hai par chori ho to khatarnak. Chhota token surakshit hai par baar-baar login karna pade. Isliye chhota access token + lamba, revoke ho sakne wala refresh token.

Refresh token ka hash kyu: DB leak ho jaye to attacker ko asli token nahi, sirf hash milega. Password jaisi soch, par yahan SHA-256 kaafi hai kyunki token 48 random bytes (384 bit) ka hai, andaza lagana naamumkin. bcrypt ki dheemi hashing sirf chhote, guess karne layak passwords ke liye zaroori hai.

js
const refreshToken = crypto.randomBytes(48).toString("hex");            // 96 hex characters
const tokenHash    = crypto.createHash("sha256").update(refreshToken).digest("hex");

Rotation (har baar naya):

text
Login:      server -> (access A1, refresh R1)       DB: R1 valid
Refresh:    client R1 bheje -> server R1 ko band kare, (A2, R2) de   DB: R1 revoked, R2 valid

Reuse detection (chori pakadna):

text
Chor ne R1 chura liya. Asli user ne R1 se refresh kiya -> R2 mila, R1 band.
Chor ab R1 bhejta hai -> R1 pehle se band hai -> "reuse detected"
-> us user ke SAARE token band (R2 bhi) -> dono ko dobara login karna padega.

Humare test me yahi dikha: purana token dobara bheja to 401 Refresh token reuse detected.

Race condition ka solution: do request ek saath wahi refresh token le kar aayein. Hum band karte hain aise:

sql
UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL

rowCount batata hai kitni row badli. 1 = hum jeete. 0 = kisi aur ne pehle band kar diya, to hum fail. Yeh check-aur-update ek atomic statement me hai, isliye do request dono nahi jeet sakte.

Reuse detection transaction ke BAHAR kyu: agar revokeAllForUser transaction ke andar hota aur uske baad throw karte, to ROLLBACK usse undo kar deta. Isliye pehle revoke-all (transaction ke bahar), phir throw.

Frontend me kahan rakhein (Phase 9):

Jagah	Fayda	Khatra
localStorage	Aasaan	XSS se JavaScript padh ke chura sakta hai
httpOnly cookie	JavaScript padh nahi sakta	CSRF ka khatra (SameSite aur CSRF token se bachav)
Memory (variable)	Sabse surakshit	Page refresh pe ud jata hai

Production recipe: refresh token httpOnly + Secure + SameSite cookie me, access token memory me. Abhi curl testing ke liye dono JSON me wapas dete hain.

2.12 User enumeration aur timing attack

User enumeration: agar "email nahi mila" aur "password galat" ka alag message dein, to attacker pata laga leta hai ki kaun si email registered hai. Isliye ek hi message ("Invalid credentials").

Timing attack: email na mile to bcrypt compare skip ho jaye, to response tez aata hai, usse bhi pata chal jata hai. Isliye email na mile tab bhi nakli compare chalate hain:

js
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);     // ek baar startup pe
const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
if (!user || !ok || !user.is_active) throw new UnauthorizedError("Invalid credentials");
2.13 RBAC aur Multi-tenancy

RBAC (Role Based Access Control): permission seedha user ko nahi, role ko dete hain. User ka role hai, role ke paas ijazat. Humare 4 role: admin, teacher, student, parent.

js
router.post("/", authorize("admin"), validate(schema), handler);   // sirf admin

Privilege escalation se bachav: createUserSchema me role sirf teacher/student/parent ho sakta hai, admin nahi. Warna koi bhi admin dusre ko admin bana ke ya khud ko upar chadha ke bachta nahi.

Multi-tenancy: ek system, kai tuition centers, data alag. Humare rule:

Har tenant-wala table me tenant_id.
tenantId hamesha JWT (req.auth) se, kabhi body ya URL se nahi. Warna koi doosre center ka tenantId bhej ke uska data chhu sakta hai.
Login ke liye slug. Production me aksar subdomain (sharma-classes.tutorhub.com) se slug nikalte hain.
js
const user = await userService.createUser({ ...req.body, tenantId: req.auth.tenantId });
//                                         ^ body ke fields    ^ yeh BAAD me, isliye body ka tenantId (agar ho) overwrite

Multi-tenancy ke 3 tareeke:

Tareeka	Fayda	Nuksaan
Shared table + tenant_id (humara)	Sasta, simple	Query me filter bhoole to data leak
Schema per tenant	Behtar alag-alag	Migration sabke liye chalani
Database per tenant	Sabse alag	Mehenga, manage mushkil
2.14 Transactions aur connection Pool

Transaction (ACID): kai SQL ek unit me: ya sab ho ya kuch bhi nahi.

Letter	Matlab
Atomicity	Sab ya kuch nahi
Consistency	Rules (constraints) hamesha sahi rahein
Isolation	Ek transaction doosre ko beech me nahi dikhta
Durability	Commit ke baad data pakka, crash pe bhi

Humne kahan use kiya: registerCenter me tenant + admin + refresh token ek transaction me. Agar user banne me error aaye to tenant bhi nahi banega (adhoori center na bache).

js
export async function withTransaction(fn) {
  const client = await pool.connect();       // transaction ke liye EK hi connection
  try {
    await client.query("BEGIN");
    const result = await fn(client);         // caller ka kaam isi client se
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");          // fail to sab undo
    throw err;                               // error dabao mat, aage bhejo
  } finally {
    client.release();                        // success ho ya fail, connection wapas
  }
}

Pool kyu: har request pe naya DB connection kholna mehenga hai. Pool pehle se kuch connection khule rakhta hai (max: 10), request udhaar leti hai aur wapas deti hai. pool.query() ek hi query ke liye hai. Transaction ke liye pool.connect() se ek client lo, kyunki BEGIN aur COMMIT ek hi connection pe hone chahiye.

finally me release() zaroori: na kiya to connection leak, kuch der me pool khatam aur server atak jata hai.

Unique violation: Postgres error code 23505. Hum use pakadkar 409 Conflict banate hain:

js
if (err.code === "23505") throw new ConflictError("This center slug is already taken");
2.15 SQL Injection aur parameterized queries

Galat (khatarnak): "SELECT * FROM users WHERE email = '" + email + "'". Attacker ' OR '1'='1 bhej ke poori table nikal sakta hai.

Sahi (humne): $1, $2 placeholders, values alag array me:

js
db.query("SELECT ... WHERE t.slug = $1 AND u.email = $2", [centerSlug, email]);

DB value ko hamesha data maanta hai, SQL nahi. Ek jagah humne string jodi (${PUBLIC_COLUMNS}) par woh humara apna constant hai, user ka input nahi.

2.16 helmet aur CORS
helmet: kai security HTTP headers apne aap lagata hai (jaise X-Content-Type-Options, Strict-Transport-Security) jo aam browser hamlon se bachate hain.
CORS: browser ek website ko doosre origin (domain+port) ki API call karne se rokta hai. Frontend (localhost:3000) aur API (localhost:4001) alag origin hain, isliye server ko Access-Control-Allow-Origin bhejna padta hai. Abhi cors() sab ko allow karta hai (development). Production me sirf apne frontend ka origin.
Dhyan: CORS sirf browser rokta hai. curl/Postman pe isse farak nahi padta, isliye CORS security ka upay nahi, sirf browser ka niyam hai.
2.17 Health check, graceful shutdown, signals

Health check (GET /health): load balancer, Docker, ECS poochte hain "zinda ho?" Agar 200 na mile, to traffic bhejna band aur restart. Abhi sirf "process zinda" batata hai (liveness). Baad me readiness (DB bhi chal raha hai?) alag jodenge.

Graceful shutdown: deploy ya scale-down me orchestrator process ko SIGTERM bhejta hai. Seedha band hua to chalte request aur DB transaction beech me kat jayenge. Hum:

js
function shutdown(signal) {
  server.close(async () => { await pool.end(); process.exit(0); });   // naye request lena band, chalte poore, DB band
  setTimeout(() => process.exit(1), 10_000).unref();                   // 10 sec me na ho to zabardasti
}
process.on("SIGTERM", () => shutdown("SIGTERM"));   // Docker/ECS band karte waqt
process.on("SIGINT",  () => shutdown("SIGINT"));    // Ctrl+C

.unref() ka matlab: sirf yeh timer akela process ko zinda na rakhe.

3. Har file kyu bani (file by file)

Har file ka format: Kyu bani / Kya karti hai / Flow / Key code / Interview hook / Aam galti.

3.1 docker-compose.yml
Kyu: Postgres aur Redis laptop pe install kiye bina ek command se chalu karne ke liye.
Kya karti hai: do containers (postgres, redis) define karti hai, ports, volumes aur healthcheck ke saath.
Flow: docker compose up -d → image download (pehli baar) → container bante → Postgres khaali volume dekhkar initdb.d ki SQL chalata hai → healthcheck pass → healthy.
Aam galti: port conflict, volume me purana password, redis ka port 6378:6378 (sahi 6379:6379).
Interview hook: "Healthcheck kyu?", "volume kya hai?", "down aur down -v me farq?"
3.2 .env, .env.example, .gitignore
Kyu: secrets code se alag rakhne ke liye.
Kya: .env asli values (git me nahi). .env.example bina secret ka namuna (git me, taaki nayi team ko pata chale kaunse variables chahiye). .gitignore batata hai ki .env aur node_modules/ git me na jayein.
Aam galti: .env ko git me daal dena (secret leak). Agar galti se ho gaya to secret turant badlo, sirf file hatana kaafi nahi, git history me rehta hai.
3.3 db/migrations/001_core.sql
Kyu: database ka structure code ki tarah versioned file me.
Kya: vector extension, user_role enum, tenants, users, refresh_tokens, index.
Flow: container pehli baar start → /docker-entrypoint-initdb.d ki files alphabetical order me chalti hain → tables ban jaate hain.
Aam galti: SQL badli par volume purana hai to chalegi nahi. docker compose down -v.
Interview hook: "Migration kya hai, kyu?", "UNIQUE (tenant_id, email) ka matlab?"
3.4 package.json
Kyu: project ki pehchaan, dependencies aur scripts.
Zaroori hisse: "type": "module" (taaki import/export chale), scripts.dev (node --watch --env-file=../../.env src/server.js), dependencies.
--watch: code file badalte hi server restart. --env-file: .env load karta hai (Node 20.6+).
Aam galti: "type": "module" bhool jana → Cannot use import statement outside a module.
3.5 src/config.js
Kyu: env variables ek jagah, validate karke. Galat config pe server shuru hi na ho (fail fast).
Flow: startup → process.env padho → zod se check → galat ho to error print + process.exit(1), sahi ho to export const config.
Interview hook: "Config kaise manage karte ho?"
3.6 src/db.js
Kyu: DB connection ek jagah, aur transaction ka reusable helper.
Kya: pool (max 10 connections) aur withTransaction(fn).
Flow (transaction): connection lo → BEGIN → fn(client) → COMMIT → (error ho to ROLLBACK + throw) → hamesha release.
Aam galti: release() bhool jana (connection leak).
Interview hook: "Connection pool kyu?", "ACID?", "transaction me pool.query kyu nahi chalti?"
3.7 src/errors.js
Kyu: error ke saath HTTP status code chale, taaki ek jagah se sahi response bane.
Kya: AppError + BadRequestError (400), UnauthorizedError (401), ForbiddenError (403), ConflictError (409).
Key code: class ForbiddenError extends AppError { constructor(m = "Forbidden") { super(403, m, "FORBIDDEN"); } }
Interview hook: "Error handling kaise design kiya?", "Operational error vs programmer error?"
3.8 src/schemas.js
Kyu: email/password/slug/name ke validation tukde ek jagah, authRoutes aur userRoutes dono use karein (DRY).
Key code: emailField = z.string().trim().email().transform(v => v.toLowerCase()), passwordField = z.string().min(8).max(72).
3.9 src/middleware/validate.js
Kyu: har route me body check dobara na likhna pade.
Flow: validate(schema) ek middleware lautata hai → schema.safeParse(req.body) → fail to next(new BadRequestError(..., details)) → pass to req.body = result.data (saaf data) aur next().
Concept: closure + higher-order function.
3.10 src/middleware/errorHandler.js
Kyu: saare errors ek jagah se sahi status aur JSON me.
Tin cheezein: asyncHandler (async errors ko next me), notFound (404), errorHandler (4-parameter function).
Flow: AppError → uska status + code + message. Kharab JSON (entity.parse.failed) → 400. Baaki kuch bhi → console me asli error, client ko sirf 500 INTERNAL "Something went wrong".
Yaad rakho: isi wajah se tumhe 500 dikha aur asli wajah server ke terminal me thi.
Aam galti: errorHandler ko routes se pehle lagana. Hamesha sabse aakhir me.
3.11 src/repositories/tenantRepository.js
Kyu: tenants table ka SQL ek jagah.
Kya: create({ name, slug }, db = pool).
Key code: INSERT INTO tenants (name, slug) VALUES ($1, $2) RETURNING id, name, slug.
3.12 src/repositories/userRepository.js
Kyu: users table ka SQL ek jagah.
Kya: create, findForLogin(centerSlug, email) (JOIN tenants, password_hash ke saath), findById (hash ke bina).
Design baat: PUBLIC_COLUMNS me password_hash nahi, taaki aam query se hash galti se bahar na jaye. Sirf login wali query hash maangti hai.
Concept: JOIN, RETURNING, ?? null.
3.13 src/repositories/refreshTokenRepository.js
Kyu: refresh token table ka SQL.
Kya: create, findByHash, revoke(id) (rowCount lautata hai), revokeAllForUser.
Key code: UPDATE ... SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL + result.rowCount.
Interview hook: "Concurrent refresh requests ko kaise sambhaloge?" (atomic update + rowCount)
3.14 src/services/tokenService.js
Kyu: token banane/check karne ka kaam alag, taaki authService sirf business flow dekhe.
Kya: signAccessToken, verifyAccessToken, generateRefreshToken, hashToken.
Key code: jwt.sign({ tid, role }, secret, { subject: user.id, expiresIn: "15m", algorithm: "HS256" }).
Interview hook: "JWT me kya rakhte ho, kya nahi?"
3.15 src/services/authService.js (sabse important)
Kyu: auth ke saare business rules ek jagah.
Kya:
Function	Kaam
registerCenter	Transaction me tenant + admin + tokens. Slug duplicate → 409
login	User dhundo, bcrypt compare (nakli bhi), 3 galtiyon ka ek message, tokens
refresh	Hash se dhundo → revoked to reuse detect → expired to 401 → user active? → transaction me purana band + naya jodi
logout	Token band (token na mile tab bhi success, idempotent)
Dhyan: issueTokens(user, db) internal helper hai, db leta hai taaki transaction ke andar bhi chale.
Aam galti: reuse detection ko transaction ke andar rakhna (rollback se mit jata).
3.16 src/services/userService.js
Kyu: admin apne center me teacher/student/parent banaye.
Key baat: tenantId argument hai par aata JWT se. Email duplicate (23505) → 409.
3.17 src/middleware/authenticate.js
Kyu: har protected route pe "tum kaun ho" check.
Flow: Authorization: Bearer <token> header padho → split(" ") → verifyAccessToken → req.auth = { userId, tenantId, role } → next(). Kuch bhi galat → 401.
Concept: req.auth aage ke saare handlers ki ekmaatra identity ka source hai.
3.18 src/middleware/authorize.js
Kyu: role check (RBAC).
Flow: authorize("admin", "teacher") → middleware lautata hai → allowedRoles.includes(req.auth.role) → nahi to 403.
Dhyan: hamesha authenticate ke baad.
3.19 src/routes/authRoutes.js
Kyu: auth ke URL ko service se jodna.
Routes: POST /register-center, /login, /refresh, /logout, GET /me (protected).
Pattern: router.post(path, validate(schema), asyncHandler(async (req, res) => { ... })).
Dhyan: /me abhi sirf token ke andar ki baat dikhata hai (DB nahi jaata). Phase 2 me DB se profile aayegi.
3.20 src/routes/userRoutes.js
Kyu: admin ka user banane wala route, RBAC ka asli udaharan.
Key code: router.use(authenticate) (poore router pe), router.post("/", authorize("admin"), validate(createUserSchema), ...).
Security: role enum me admin nahi, tenantId JWT se.
3.21 src/app.js
Kyu: express app banana alag function me (createApp()), taaki baad me bina port khole test kar sakein.
Order (matter karta hai): helmet → cors → express.json → /health → routes → notFound → errorHandler.
3.22 src/server.js
Kyu: program ka entry point. Port pe sunna aur band hone par saaf-safai.
Flow: createApp().listen(PORT) → SIGTERM/SIGINT pe server.close() → pool.end() → process.exit(0).
4. End-to-end flows (kadam-dar-kadam)
4.1 Register center
text
POST /api/v1/auth/register-center  { centerName, slug, name, email, password }
 1. validate        : zod check (slug pattern, email lowercase, password 8..72)
 2. authService.registerCenter:
      a. bcrypt.hash(password, 12)                 (transaction ke bahar)
      b. withTransaction:
           - INSERT tenant            -> tenant row
           - INSERT user (role admin) -> user row (password_hash nahi lautta)
           - issueTokens              -> access JWT + refresh random, hash DB me
         COMMIT
      c. slug duplicate (23505) -> 409
 3. response 201 { tenant, user, accessToken, refreshToken }
4.2 Login
text
POST /api/v1/auth/login  { centerSlug, email, password }
 1. validate
 2. findForLogin (JOIN tenants on slug + email)   -> user ya null
 3. bcrypt.compare(password, user ? hash : DUMMY_HASH)
 4. !user || !ok || !is_active  -> 401 "Invalid credentials" (ek hi message)
 5. issueTokens -> 200 { user (hash ke bina), accessToken, refreshToken }
4.3 Protected route (/me)
text
GET /api/v1/auth/me   Header: Authorization: Bearer <accessToken>
 authenticate: header -> verify (signature + exp) -> req.auth
 handler: res.json({ auth: req.auth })
 Token nahi/galat/expire -> 401
4.4 RBAC (admin teacher banata hai, teacher nahi bana sakta)
text
Admin token  -> authenticate ok -> authorize("admin") ok -> validate ok -> 201
Teacher token-> authenticate ok -> authorize("admin") FAIL -> 403
Token nahi   -> authenticate FAIL -> 401
4.5 Refresh with rotation aur reuse detection
text
POST /auth/refresh { refreshToken: R1 }
 1. hash(R1) se DB me dhundo     -> nahi mila: 401
 2. revoked_at bhara hai?        -> HAAN: us user ke saare token band, 401 "reuse detected"
 3. expires_at nikal gaya?       -> 401 "expired"
 4. user active hai?             -> nahi: 401
 5. transaction:
      revoke(R1) rowCount == 0?  -> 401 "already used" (race)
      issueTokens                -> (A2, R2)
 6. 200 { accessToken: A2, refreshToken: R2 }
4.6 Logout
text
POST /auth/logout { refreshToken }
 hash se dhundo -> mila to revoke -> hamesha 204 (idempotent)
 Dhyan: access token 15 min tak chalta rahega (stateless hai). Isliye access token chhota rakhte hain.
5. Commands cheat sheet
5.1 Docker
Command	Kaam
docker compose up -d	Sab containers background me chalao
docker compose ps	Kaun chal raha hai, kaun healthy
docker compose logs postgres --tail 30	Postgres ke aakhri 30 log (crash ki wajah yahan)
docker compose down	Containers hatao, data bachega
docker compose down -v	Containers aur volume hatao, data jayega (fresh start)
docker ps -a	Saare containers, band wale bhi
docker exec -it tutorhub-postgres psql -U tutorhub -d tutorhub	Postgres ke andar SQL shell
docker exec tutorhub-postgres env	Container ke environment variables
5.2 psql (Postgres ke andar)
sql
\dt                      -- tables ki list
\d users                 -- users table ka structure
SELECT * FROM tenants;
SELECT id, email, role FROM users;
SELECT left(token_hash, 8) AS hash, revoked_at IS NOT NULL AS revoked, expires_at FROM refresh_tokens;
\q                       -- bahar niklo

Seedha ek command me: docker exec -it tutorhub-postgres psql -U tutorhub -d tutorhub -c "\dt"

5.3 npm / node
powershell
cd services\auth
npm install                    # package.json ki dependencies lagao
npm run dev                    # node --watch ... (restart on change)
node -v                        # 20.6+ chahiye (--env-file ke liye)

# Random secret banane ke liye
node -p "crypto.randomBytes(48).toString('hex')"

# DB connection ka akela test (server ke bina)
node --env-file=../../.env -e "import('pg').then(async ({default:pg})=>{const c=new pg.Client({connectionString:process.env.DATABASE_URL});await c.connect();console.log((await c.query('select current_user')).rows);await c.end()})"
5.4 API test: PowerShell (Windows)

PowerShell me bash wali curl (\" escape) nahi chalti. Invoke-RestMethod use karo:

powershell
# POST with JSON body
$body = @{ centerName="Sharma Classes"; slug="sharma-classes"; name="Rajesh Sharma"; email="rajesh@example.com"; password="Password123" } | ConvertTo-Json
$r = Invoke-RestMethod -Method Post -Uri http://localhost:4001/api/v1/auth/register-center -ContentType "application/json" -Body $body
$admin = $r.accessToken; $refresh1 = $r.refreshToken

# Token ke saath GET
Invoke-RestMethod http://localhost:4001/api/v1/auth/me -Headers @{ Authorization = "Bearer $admin" }

# 4xx pe PowerShell error throw karta hai, status aur body aise dekho
try { Invoke-RestMethod -Method Post -Uri http://localhost:4001/api/v1/users -Headers @{ Authorization = "Bearer $teacher" } -ContentType "application/json" -Body $s }
catch { $_.Exception.Response.StatusCode.value__; $_.ErrorDetails.Message }

@{ ... } PowerShell ka object (hash table) hai, ConvertTo-Json use JSON text bana deta hai. $r.accessToken object se field leta hai.

5.5 API test: bash / Mac / Linux / Git Bash
bash
curl -X POST http://localhost:4001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"centerSlug":"sharma-classes","email":"rajesh@example.com","password":"Password123"}'

curl http://localhost:4001/api/v1/auth/me -H "Authorization: Bearer <TOKEN>"

\ line-continuation sirf bash me. PowerShell me ` (backtick) hota hai.

5.6 Test checklist (Phase 1 pass hone ke liye)
Test	Expected
GET /health	200 {"status":"ok"}
Register	201, tokens, password_hash nahi dikhna chahiye
Wahi slug dobara	409
Password "123"	400, details me password
Galat password / galat email	401, ek hi message "Invalid credentials"
/me bina token	401
Admin teacher banaye	201
Teacher user banaye	403
Refresh	naya jodi
Purana refresh dobara	401 reuse detected, aur naya wala bhi ab 401
6. Debugging playbook (jo humare saath hua)
6.1 Kya hua tha (timeline)
Symptom	Asli wajah	Seekh
curl: URL rejected: Found a backslash	PowerShell me bash wali \" quoting	PowerShell me Invoke-RestMethod
Failed to connect to localhost:4001	npm run dev chal hi nahi raha tha	Server ek terminal me chale, test dusre me
500 INTERNAL	Server ne DB error ko chhupa diya (security)	500 dikhe to server ka terminal dekho
28P01 password authentication failed for user "tutorhub"	Node galat Postgres se baat kar raha tha	Port aur docker compose ps check
docker compose ps me postgres gayab	Postgres container start hote hi band	docker compose logs postgres
5433 pe wslrelay / com.docker.backend	Docker kisi aur container ke liye port pakde tha	Bilkul naya port (5544)
psql ... password failed for user postgres	Docker DB me postgres user hai hi nahi (humne tutorhub banaya)	User aur password compose wale hi
docker exec ... psql -U tutorhub chala par app me password fail	Container ke andar login bina password ke hota hai, isse password sahi hone ka saboot nahi	Password test TCP/Node se karo

Fix: docker-compose.yml me "5544:5432", .env me localhost:5544, docker compose down -v phir up -d, npm run dev restart.

Honest note: Postgres container pehle kyu band hua uska exact reason hum logs se confirm nahi kar paye. Sabse sambhav wajah port ya purana volume. Agle baar pehle docker compose logs postgres dekho.

6.2 Layer-by-layer elimination (hamesha isi order me)
text
1. Docker chal raha hai?        docker compose ps               (postgres "healthy")
2. Postgres crash to nahi?      docker compose logs postgres
3. Port pe kaun hai?            Get-NetTCPConnection -LocalPort 5544 -State Listen
4. Node se DB connect hota hai? node --env-file=../../.env -e "..."   (section 5.3)
5. Tables bani hain?            docker exec ... psql -c "\dt"
6. Server chal raha hai?        npm run dev, "listening on :4001"
7. Server ka asli error         npm run dev wale terminal ka stack trace
8. Sab bigad jaye               docker compose down -v ; docker compose up -d
6.3 Error code ko padhna seekho
Error / code	Matlab	Pehla fix
28P01	Password authentication failed (galat server ya password)	Port, .env, down -v
ECONNREFUSED	Us port pe kuch sun hi nahi raha	docker compose ps, container chalao
3D000	Database exist nahi karta	.env me DB naam
42P01	relation does not exist (table nahi)	Migration chalao: down -v + up -d
23505	Unique violation (duplicate)	Normal, 409 me badla jata hai
EADDRINUSE	Port pe koi pehle se	Purana process band karo / port badlo
ERR_MODULE_NOT_FOUND	Import me .js extension nahi	"./db.js" likho
Cannot use import statement outside a module	"type": "module" nahi	package.json me add
node: bad option: --env-file	Node purana	Node 20.6+
Invalid environment variables	.env nahi mila / galat jagah	.env root me, services/auth se chalao
6.4 Teen niyam
500 ka matlab client ko mat dekho, server ka terminal dekho. Client ko chhupaya jaata hai, log me asli wajah hoti hai.
.env ya compose badlo to restart. --watch .env nahi dekhta; compose ke baad docker compose up -d dobara.
Andaza mat lagao, ek-ek layer cheez ko elimination se check karo. Interview me "production debugging kaise karte ho?" ka yahi jawab hai.
7. Interview Q&A

Jawab apne shabdon me bolo, ratta mat maro. Har jawab ka pehla vaakya seedha faisla hota hai.

A. Auth

Q1. Session aur JWT me kya farq hai, tumne JWT kyu chuna? Session me server har user ki state store karta hai (memory/Redis), isliye scale pe sab servers ko wahi store dekhna padta hai. JWT me identity token ke andar signed hoti hai, to koi bhi server bina DB gaye verify kar leta hai, jo microservices me kaam aata hai. Kamzori: expire hone se pehle wapas nahi le sakte. Isliye access token 15 min ka aur lamba kaam revoke ho sakne wale refresh token se.

Q2. Do token (access + refresh) kyu? Ek lamba token chori ho to bahut nuksaan. Ek chhota token baar-baar login karwata hai. Isliye chhota stateless access token (15 min) aur lamba refresh token jo DB me hai aur revoke ho sakta hai.

Q3. Refresh token ko hash karke kyu rakhte ho? DB leak ho jaye to attacker ko asli token nahi milta. Token 48 random bytes ka hai, andaza naamumkin, isliye tez SHA-256 kaafi hai. Password ke liye bcrypt isliye ki password chhote aur guess karne layak hote hain.

Q4. Rotation aur reuse detection samjhao. Har refresh pe purana token band aur naya milta hai. Band kiya hua token dobara aaye to chori ka shak, us user ke saare token band karke dobara login karwate hain. Do request ek saath aayein to UPDATE ... WHERE revoked_at IS NULL ka rowCount batata hai kaun jeeta.

Q5. Tokens frontend me kahan rakhoge? Refresh token httpOnly + Secure + SameSite cookie me (JavaScript padh nahi sakta, XSS se chori mushkil), access token memory me. localStorage aasaan hai par XSS me chori ho jata hai. Cookie me CSRF ka dhyan (SameSite aur CSRF token).

Q6. 401 aur 403 me farq? 401: pehchaan nahi hui (token nahi/galat/expire). 403: pehchaan hui par ijazat nahi. Humare code me authenticate 401, authorize 403.

Q7. Login me "email galat" aur "password galat" ka alag message kyu nahi? User enumeration se bachne ke liye (attacker ko pata na chale kaun si email registered hai). Aur email na mile tab bhi nakli bcrypt compare chalate hain taaki response time se bhi pata na chale.

Q8. Password ke liye bcrypt kyu, SHA-256 kyu nahi? SHA-256 tez hai, attacker lakhon guess/sec laga sakta hai. bcrypt jaan-boojhkar dheema hai, cost factor se aur dheema ho sakta hai, aur har hash me salt hota hai.

Q9. JWT me kya rakhte ho, kya nahi? Rakhte: sub, tid, role, exp. Nahi rakhte: password, secret, ya koi sensitive data, kyunki payload sirf encoded hai, padha ja sakta hai. Signature sirf yeh batata hai ki kisi ne badla nahi.

Q10. Logout JWT me kaise hota hai jab JWT stateless hai? Refresh token ko DB me revoke karte hain, to naya access token nahi milega. Access token 15 min tak chal sakta hai, isliye usko chhota rakhte hain. Turant band karna ho to token denylist (Redis) rakh sakte hain, par stateless ka fayda kam ho jata hai.

Q11. HS256 aur RS256 me kya farq, kab kaun? HS256 ek shared secret, jo verify kar sakta hai wo sign bhi kar sakta hai. RS256 me private key se sign, public key se verify. Kai microservices me RS256, taaki sirf auth service token bana sake aur baaki sirf verify karein.

Q12. algorithms: ["HS256"] verify me kyu likha? Warna attacker alg: none ya doosra algorithm bata kar verification ko chaka de sakta hai. Allowed algorithm fix rakhte hain.

B. Database

Q13. UNIQUE (tenant_id, email) ka matlab? Ek center me ek email ek hi baar, par alag centers me wahi email ho sakti hai. Isliye login me center ka slug bhi chahiye.

Q14. UUID aur auto-increment id me kya farq? UUID guess nahi hota (URL me id dikhne pe /users/5 jaisi guess nahi), alag servers pe bhi bina conflict banta hai. Auto-increment chhota, tez, index ke liye behtar. Public-facing id ke liye UUID.

Q15. Index kya karta hai, kab nahi lagana chahiye? Dhundhna tez karta hai (kitab ki index jaisa). Cost: write dheema aur jagah zyada. Jo column baar-baar filter/join hota hai usi pe lagao, har column pe nahi.

Q16. Transaction kya hai, tumne kahan use kiya? Kai SQL ko ek unit banata hai: sab ya kuch nahi. registerCenter me tenant + admin + token ek transaction me, taaki adhoori state na bache.

Q17. Pool kyu, aur transaction me pool.query kyu nahi? Naya connection kholna mehenga hai, pool pehle se khule connection reuse karta hai. Transaction ke BEGIN, query aur COMMIT ek hi connection pe hone chahiye, isliye pool.connect() se ek client lete hain.

Q18. SQL injection se kaise bachte ho? Parameterized queries ($1, $2), values alag array me. DB unhe hamesha data maanta hai.

Q19. ON DELETE CASCADE ka khatra? Parent hatao to bachche chupchap hat jaate hain. Galti se tenant delete hua to uska sab kuch jayega. Isliye production me aksar soft delete (is_active/deleted_at) aur bade delete pe confirmation.

Q20. Migration kyu, aur initdb.d ki limitation? Schema versioned file me, har jagah same. initdb.d sirf khaali volume pe chalta hai, badlav ke liye asli migration tool chahiye (Phase 2 ke baad).

C. Docker

Q21. Image, container, volume me farq? Image taiyar template, container uska chalta roop, volume container ke bahar rakha data jo container hatne pe bhi bachta hai.

Q22. docker compose down aur down -v me farq? down containers hatata hai, volume (data) rakhta hai. down -v volume bhi hata deta hai, fresh start.

Q23. Healthcheck kyu? Up ka matlab sirf process chal raha hai. healthy matlab service sach me request le sakti hai. Dusri service tabhi chalaate hain jab dependency healthy ho.

Q24. Port mapping 5544:5432 ka matlab? Laptop ke 5544 pe aane wala traffic container ke andar 5432 pe jata hai. Pehla host ka, doosra container ka.

D. Node / Express

Q25. Middleware kya hai, order kyu matter karta hai? (req, res, next) function jo request ke raaste me hota hai. Upar se neeche chalte hain. authorize ko req.auth chahiye jo authenticate lagata hai, isliye pehle authenticate.

Q26. Express me error handling kaise karte ho? Custom error classes (status ke saath), service me throw, aur ek central 4-parameter errorHandler sabse aakhir me. Unknown error pe client ko generic 500, asli detail sirf log me.

Q27. async/await kya karta hai? Server atak kyu nahi jata? await us function ko rokta hai, par Node ka event loop doosre requests chalata rehta hai. Blocking sirf CPU-heavy kaam me hota hai. Isliye bcrypt ka async version (bcrypt.hash) use kiya, hashSync sirf startup pe ek baar (DUMMY_HASH). Dhyan: bcryptjs pure JS hai, wo kaam ko chhote tukdo me baantkar event loop ko saans lene deta hai; native bcrypt kaam thread pool me bhejta hai, isliye heavy load me wo behtar hai.

Q28. ES modules aur CommonJS? ES modules me import/export ("type": "module", import me .js extension zaroori). CommonJS me require/module.exports. Naya standard ES modules hai.

E. LLD / Design

Q29. Layered architecture aur repository pattern kyu? Har layer ka ek kaam: route URL jodta hai, service business rule, repository SQL. Test me repository mock kar sakte hain, aur DB badle to sirf repository badlega. Kamzori: chhote project me extra files.

Q30. SOLID apne code se samjhao. Single Responsibility: authorize sirf role dekhta hai. Dependency Inversion: service SQL nahi jaanti, repository se baat karti hai. Open/Closed: naya role/route jodo, purana code chhue bina.

Q31. Multi-tenant me data leak kaise rokte ho? Har table me tenant_id, aur tenantId hamesha JWT se, kabhi body/URL se nahi. Repository me filter zabardasti. Behtar: Postgres Row Level Security bhi (defence in depth).

F. Security aur Ops

Q32. CORS kya hai, kya yeh security hai? Browser ka niyam jo ek origin ki website ko doosre origin ki API call karne se rokta hai. Yeh server ko protect nahi karta (curl pe lagu nahi), sirf browser me user ko doosri site se bachata hai.

Q33. XSS aur CSRF me farq? XSS: attacker ka script tumhari site me chalta hai (token chura sakta hai). CSRF: attacker user ke browser se tumhari site ko request bhijwata hai (cookie apne aap jati hai). httpOnly XSS se chori rokta hai, SameSite/CSRF token CSRF se.

Q34. Secrets kaise manage karte ho? Local me .env (git me nahi), production me AWS Secrets Manager / SSM Parameter Store. Galti se commit ho jaye to secret turant badlo.

Q35. Graceful shutdown kyu? Deploy me SIGTERM aata hai. Seedha band hua to chalte request aur transaction kat jayenge. Naye request lena band, chalte poore, DB pool band, exit.

Q36. Health check kyu, liveness aur readiness? Liveness: process zinda hai? Readiness: DB jaisi dependencies ready hain? Load balancer readiness fail pe traffic bhejna band karta hai.

G. System design follow-ups

Q37. "Ek auth system design karo." Requirements (register/login/logout/roles, scale, security). Phir: password bcrypt, access JWT (short) + refresh token (DB, rotation), RBAC, multi-tenancy (tid). Phir scale: stateless access token ke saath kai instances, refresh token DB/Redis, login pe rate limit, account lockout, MFA/SSO (OAuth2/OIDC) baad me. Aakhir me trade-offs (JWT revoke, cookie vs header).

Q38. "1 million users tak scale kaise karoge?" Auth service stateless hai, to horizontally scale (kai instances, load balancer). Bottleneck: bcrypt CPU (alag worker/instance), refresh_tokens table (index, expired rows cleanup, ya Redis), read replica. Login pe rate limit.

Q39. "Brute-force login se kaise bachoge?" Login pe rate limit (IP aur account dono), account lockout/backoff, CAPTCHA, aur anomaly alert. Humara Phase 3 yahi karega (Redis token bucket).

Q40. "Production debugging kaise karte ho?" Pehle logs aur error code, phir layer-by-layer elimination (network, port, DB, app), ek-ek check, andaza nahi. Request id se logs jodte hain. (Humara Docker/Postgres wala incident iska asli udaharan hai.)

8. Bina dekhe likho (self-test)

Har ek ko kagaz/editor me bina notes dekhe likho, phir section se milao.

Samjhao (shabdon me):

[ ] 1. Authentication vs authorization, aur humari kaunsi file kya karti hai.
[ ] 2. Request ka poora flow POST /api/v1/users (middleware order ke saath).
[ ] 3. Access vs refresh token, rotation, reuse detection (ek diagram banao).
[ ] 4. Reuse detection transaction ke bahar kyu hai?
[ ] 5. tenantId JWT se kyu, body se kyu nahi?
[ ] 6. bcrypt vs SHA-256, aur refresh token ke liye SHA-256 kyu theek hai.
[ ] 7. Layered architecture aur repository pattern ka fayda-nuksaan.
[ ] 8. down vs down -v, aur initdb.d ki limitation.

Syntax (code bina dekhe):

[ ] 9. users aur refresh_tokens ka CREATE TABLE.
[ ] 10. withTransaction ka try/catch/finally.
[ ] 11. authorize(...allowedRoles) middleware.
[ ] 12. authenticate middleware (header split se req.auth tak).
[ ] 13. validate(schema) aur ek zod schema.
[ ] 14. errorHandler (4 parameters) aur asyncHandler.
[ ] 15. refresh() ke 6 steps (reuse, expiry, user active, transaction rotate).
[ ] 16. docker-compose.yml ka postgres hissa (port, volume, healthcheck).

Debugging:

[ ] 17. 28P01 aaye to tum kaun-kaun se 5 check karoge (order me)?
[ ] 18. 500 dikhe aur client me wajah na ho to kahan dekhoge?
9. Phase 1 ki kamiyan (jo aage aayengi)

Interview me "isme kya improve karoge?" poochte hain, yeh list tumhara jawab hai.

Kami	Kyu zaroori	Kab
Login pe rate limit, account lockout	Brute-force se bachav	Phase 3 (Redis)
httpOnly cookie me refresh token	XSS se surakshit	Phase 9 (frontend)
Expired/revoked refresh tokens ka cleanup	Table badhti jaayegi	Scheduled job (Phase 4+)
Email verify, password reset, MFA	Real product zaroorat	Baad me
RS256 (public/private key)	Kai services me verify	Gateway ke saath
Structured logging + request id	Production debugging	Phase 6
Automated tests	Regression se bachav	Jab repository mock kar sakte hain
/me DB se profile	Abhi sirf token ki baat	Phase 2
Readiness check (DB ping)	Load balancer ko sahi signal	Phase 6
4xx ko log na karna (sirf 5xx)	Log me shor kam	Jab logging banega
CORS sirf apne origin pe, HTTPS	Production security	Phase 6 / 10
Asli migration tool	initdb.d sirf khaali volume pe	Phase 2 ke baad
Secrets Manager	.env production me nahi	Phase 10 (AWS)
Agla step: Phase 2

002_academic.sql (batches, students, parent link, attendance, fees) → CRUD APIs → attendance bulk upsert (idempotent) → fees payment transaction → indexing aur pagination. Wahi style: har line commented, file kyu bani, interview Q&A.

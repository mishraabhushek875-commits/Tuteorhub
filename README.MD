TutorHub

A multi-tenant tuition management platform. Teachers manage batches, attendance, fees, tests and study material; students and parents get their own views; an AI layer (RAG + LangGraph agents) answers doubts and analyses weak topics.

Built phase by phase as a production-style system-design project: layered Node.js backend, PostgreSQL, Redis, Docker, and (coming) caching, rate limiting, queues, RAG, agents, Next.js and AWS.

Status: Phase 0 (design) and Phase 1 (Docker, Postgres, Auth, RBAC) are done. Phase 2 (batches, attendance, fees) is in progress. See the roadmap.

Features (so far)
Multi-tenant by design: every tuition centre is a tenant, identified by a slug
Register a centre (creates the tenant and its first admin in one transaction)
Login with centre slug + email + password
JWT access token (15 min) and refresh token (7 days) with rotation and reuse detection
Role-based access control (RBAC): admin, teacher, student, parent
Admin creates teacher, student and parent accounts inside their own centre
Request validation (zod), central error handling, health check, graceful shutdown
Tech stack
Layer	Technology
Runtime / API	Node.js 20.6+, Express
Database	PostgreSQL 16 with pgvector (Docker image pgvector/pgvector:pg16)
Cache / queue (coming)	Redis 7
Auth	JWT (jsonwebtoken), bcryptjs, SHA-256 hashed refresh tokens
Validation	zod
Security	helmet, cors, parameterised SQL
Containers	Docker, Docker Compose
Coming	BullMQ, Nginx, LangGraph.js + RAG, Next.js, Redux Toolkit, Tailwind, AWS
Architecture
text
Client
  |
  v
Express app  --  helmet, cors, json
  |
  |-- authenticate  (JWT -> req.auth { userId, tenantId, role })      401
  |-- authorize     (role check, RBAC)                                403
  |-- validate      (zod schema)                                      400
  v
Route  ->  Service (business rules)  ->  Repository (SQL only)  ->  PostgreSQL
                                                                 (pg connection pool)
Any error -> next(err) -> errorHandler -> correct status + JSON

Layer rules: a route wires URL to service, a service holds business rules (no SQL, no req/res), a repository holds SQL only. The tenant id always comes from the verified JWT, never from the request body.

Project structure
text
tutorhub/
  docker-compose.yml          Postgres + Redis
  .env                        local secrets (not committed)
  .env.example                template of required variables
  db/migrations/              versioned SQL (run on first container start)
  services/auth/
    package.json
    src/
      server.js               listen + graceful shutdown
      app.js                  express app
      config.js               env validation (fail fast)
      db.js                   pg Pool + withTransaction helper
      errors.js               AppError and subclasses
      schemas.js              shared zod fields
      middleware/             authenticate, authorize, validate, errorHandler
      repositories/           SQL only
      services/               token, auth and user business logic
      routes/                 HTTP routes
Getting started
Prerequisites
Node.js 20.6 or newer (node -v), needed for --env-file
Docker Desktop
1. Clone and configure
bash
git clone <your-repo-url> tutorhub
cd tutorhub

Create .env in the repo root (copy .env.example and fill it in):

dotenv
NODE_ENV=development
PORT=4001
DATABASE_URL=postgres://tutorhub:tutorhub_dev_pw@localhost:5544/tutorhub
# generate: node -p "crypto.randomBytes(48).toString('hex')"
JWT_SECRET=replace-with-a-random-string-of-at-least-32-characters
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_DAYS=7
2. Start Postgres and Redis
bash
docker compose up -d
docker compose ps          # wait until postgres shows "healthy"

The SQL files in db/migrations/ run automatically only the first time the data volume is created. To reset the database (this deletes local data):

bash
docker compose down -v
docker compose up -d
3. Run the API
bash
cd services/auth
npm install
npm run dev                # "auth service listening on :4001"

Check it: GET http://localhost:4001/health returns {"status":"ok"}.

API reference (Phase 1)

Base URL: http://localhost:4001/api/v1. Protected routes need Authorization: Bearer <accessToken>.

Method	Path	Auth	Description
POST	/auth/register-center	public	Create a centre and its admin. Returns tokens
POST	/auth/login	public	Login with centerSlug, email, password
POST	/auth/refresh	public	Exchange a refresh token for a new pair (rotation)
POST	/auth/logout	public	Revoke a refresh token (idempotent)
GET	/auth/me	any logged-in user	Shows the identity inside the token
POST	/users	admin	Create a teacher, student or parent in your centre

Status codes: 200 ok, 201 created, 204 no content, 400 validation, 401 not authenticated, 403 not allowed, 404 not found, 409 duplicate, 500 server error.

Example (PowerShell)
powershell
$body = @{ centerName="Sharma Classes"; slug="sharma-classes"; name="Rajesh Sharma"; email="rajesh@example.com"; password="Password123" } | ConvertTo-Json
$r = Invoke-RestMethod -Method Post -Uri http://localhost:4001/api/v1/auth/register-center -ContentType "application/json" -Body $body
$admin = $r.accessToken
Invoke-RestMethod http://localhost:4001/api/v1/auth/me -Headers @{ Authorization = "Bearer $admin" }
Example (bash)
bash
curl -X POST http://localhost:4001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"centerSlug":"sharma-classes","email":"rajesh@example.com","password":"Password123"}'
Security notes
Passwords are hashed with bcrypt (cost 12); a dummy compare runs when the email is unknown so response time does not reveal valid emails
Refresh tokens are random, stored only as SHA-256 hashes, rotated on every use; reusing a revoked token revokes all of that user's tokens
JWT payload carries only sub, tid (tenant id), role; algorithm is pinned to HS256 on verify
tenantId is taken from the token, never from the request body
All SQL is parameterised; unknown errors return a generic 500 and are logged server-side only
Troubleshooting
Symptom	Likely cause	Fix
Invalid environment variables	.env missing or in the wrong folder	Put .env in the repo root, run npm run dev from services/auth
node: bad option: --env-file	Old Node	Install Node 20.6+
ECONNREFUSED to the database	Postgres not running or wrong port	docker compose ps, check DATABASE_URL port
password authentication failed (28P01)	Connecting to a different Postgres, or the volume was created with another password	Check what owns the port, then docker compose down -v && docker compose up -d
relation "tenants" does not exist	Migration did not run	docker compose down -v && docker compose up -d
EADDRINUSE	Port already in use	Stop the other process or change PORT
ERR_MODULE_NOT_FOUND	Missing .js in an import	Use "./db.js" style imports
500 with no detail	Details are hidden on purpose	Read the server terminal output

On Windows PowerShell, use Invoke-RestMethod (bash curl quoting does not work there). If port 5544 is also taken, change the left side of "5544:5432" in docker-compose.yml and the port in DATABASE_URL. Restart npm run dev after changing .env.

Roadmap
Phase	Scope	Status
0	Requirements, capacity estimate, schema, API design	Done
1	Docker, Postgres, Auth, RBAC	Done
2	Batches, students, attendance (bulk upsert), fees (transactions), indexing, pagination	In progress
3	Redis: caching and rate limiting (token bucket / sliding window)	Planned
4	Notification service (BullMQ, retries, dead-letter queue)	Planned
5	Tests, results, topic-wise reports	Planned
6	Nginx, API gateway, load balancing	Planned
7	RAG service (pgvector, chunking, hybrid search)	Planned
8	LangGraph.js agents (student assistant, teacher agent)	Planned
9	Frontend: Next.js, Redux Toolkit, Tailwind	Planned
10	AWS deployment (ECS, RDS, ElastiCache, S3) and CI/CD	Planned
Design decisions
PostgreSQL + pgvector instead of a separate vector database: relational data (fees, marks) needs transactions, and embeddings can live in the same database at this scale
Shared schema with tenant_id for multi-tenancy: cheapest to run, easy to shard later by tenant
Short-lived access token + revocable refresh token: stateless verification with the ability to cut off a stolen session
Modular monolith first, split into services behind a gateway when module boundaries are proven (Phase 6)
License

For learning and portfolio use.
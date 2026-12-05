# Docker + Compose + psql: Commands aur Flags (Revision + Interview Notes)

Yeh file TutorHub project me jo Docker aur Postgres ke commands humne use kiye, unka poora hisaab hai: **kya karta hai, kab use karte hain, flag ka matlab, aur interview me kya poochte hain.** Har section me pehle concept, phir command, phir yaad rakhne wali baat.

Format: command ke saath `# comment` me matlab. Commands PowerShell aur bash dono me chalte hain jab tak alag se na likha ho.

---

## Table of Contents

1. Mental model (image, container, volume, network)
2. Daily commands (docker)
3. Flags ki asli pehchaan (`-d`, `-v`, `-u/-U`, `-p`, `-it`, `-f`, `-c`...)
4. Docker Compose commands
5. `docker-compose.yml` ke har key ka matlab
6. psql (Postgres ka SQL tool)
7. Networking: `localhost` ka sabse bada jaal
8. Volumes aur data (backup, restore)
9. Dockerfile basics (aage Phase 10 me kaam aayega)
10. PowerShell vs bash
11. Troubleshooting (jo humare saath hua + aam)
12. Interview Q&A
13. Bina dekhe likho (self-test)

---

## 1. Mental model

| Cheez | Kya hai | Analogy |
| --- | --- | --- |
| **Image** | Taiyar template, sirf padhne layak (`pgvector/pgvector:pg16`) | Recipe |
| **Container** | Image ka chalta hua roop (`tutorhub-postgres`) | Banaya hua khana |
| **Volume** | Container ke bahar rakha data, container hatne par bhi bachta hai (`pgdata`) | Fridge |
| **Network** | Containers ka aapas ka private network | Ghar ka wifi |
| **Registry** | Images ka godaam (Docker Hub) | App store |
| **Dockerfile** | Apni image banane ki recipe-file | Recipe likhna |
| **Compose file** | Kai containers ek saath define karne ki file | Poore menu ka order |

```text
Dockerfile --(docker build)--> Image --(docker run)--> Container
                                  ^                        |
                          docker pull/push                 +-- Volume (data bachta hai)
                            (Registry)                     +-- Network (dusre containers se baat)
```

**Container VM nahi hai.** VM poora operating system leke chalta hai (bhaari). Container host ka kernel share karta hai aur sirf apna process aur files alag rakhta hai (halka, second me start).

---

## 2. Daily commands (docker)

### Dekhna

| Command | Kaam |
| --- | --- |
| `docker ps` | **Chalte hue** containers |
| `docker ps -a` | **Saare** containers (band wale bhi). Humare case me `tutorhub-postgres` band tha, yahin dikhta |
| `docker images` | Download ki hui images |
| `docker logs <naam>` | Container ke log |
| `docker logs -f --tail 50 <naam>` | Aakhri 50 line aur naye aate log live (`-f` = follow, Ctrl+C se bahar) |
| `docker inspect <naam>` | Container ki poori detail (JSON): ip, mounts, env, ports |
| `docker inspect --format "{{.State.Status}}" <naam>` | Sirf ek field (yahan status: running/exited) |
| `docker stats --no-stream` | CPU/memory ka snapshot |
| `docker port <naam>` | Kaunsa host port kaunse container port se juda hai |
| `docker top <naam>` | Container ke andar chalte processes |

### Chalana / rokna

| Command | Kaam |
| --- | --- |
| `docker start <naam>` | Band container ko chalao (data wahi) |
| `docker stop <naam>` | Pyaar se roko (SIGTERM, 10 sec baad zabardasti) |
| `docker restart <naam>` | Stop + start |
| `docker rm <naam>` | Band container hatao (chalte ko `-f` se: `docker rm -f <naam>`) |
| `docker rmi <image>` | Image hatao |
| `docker pull <image>` | Image download |

### Andar ghusna / file lena-dena

| Command | Kaam |
| --- | --- |
| `docker exec <naam> <command>` | Chalte container ke **andar** command chalao |
| `docker exec -it <naam> sh` | Andar ka terminal kholo (alpine me `sh`, Debian/Ubuntu image me `bash`) |
| `docker cp <laptop file> <naam>:<andar ka path>` | Laptop se container me file |
| `docker cp <naam>:<andar ka path> <laptop folder>` | Container se laptop pe file |

`docker exec` sirf **chalte** container me kaam karta hai. "is not running" aaye to pehle `docker start` ya `docker compose up -d`.

### Safai (savdhaan)

| Command | Kya hatata hai | Khatra |
| --- | --- | --- |
| `docker container prune` | Saare band containers | Kam |
| `docker image prune` | Bina naam (dangling) images | Kam |
| `docker volume ls` / `docker volume rm <naam>` | Volumes dekhna / hatana | **Volume hatane se database ka data jata hai** |
| `docker system df` | Kitni jagah kis cheez ne li | Sirf dekhna |
| `docker system prune` | Band containers, bekaar network, dangling images | Dhyan do |
| `docker system prune -a --volumes` | **Sab kuch** jo chal nahi raha, volumes bhi | Bahut khatarnak: dusre projects ka data bhi ja sakta hai |

Tumhare laptop pe dusre projects ke containers bhi hain (`securelearn-*`). `prune -a --volumes` unhe bhi bigad sakta hai. Hamesha pehle `docker ps -a` aur `docker volume ls` dekho.

### `docker run` (compose ke bina seedha container)

Compose ye sab hamare liye karta hai, par `run` samajhna zaroori hai kyunki compose ki har setting isi ke flags ka roop hai:

```powershell
docker run -d --name pg-test `
  -e POSTGRES_USER=tutorhub -e POSTGRES_PASSWORD=tutorhub_dev_pw -e POSTGRES_DB=tutorhub `
  -p 5544:5432 `
  -v pgdata:/var/lib/postgresql/data `
  --restart unless-stopped `
  pgvector/pgvector:pg16
```

| Flag | Matlab | Compose me kahan |
| --- | --- | --- |
| `-d` | Background (detached) | `up -d` |
| `--name` | Container ka naam | `container_name` |
| `-e KEY=val` | Environment variable | `environment:` |
| `-p host:container` | Port mapping | `ports:` |
| `-v naam:/path` | Volume lagana | `volumes:` |
| `--restart unless-stopped` | Docker restart ke baad bhi apne aap uthe | `restart:` |
| `--rm` | Band hote hi container hata do (ek baar ke kaam ke liye) | (compose me nahi) |
| `--network naam` | Kis network me | `networks:` |
| `-w /dir` | Andar ki working directory | `working_dir:` |

---

## 3. Flags ki asli pehchaan

**Do niyam:** (1) **Flag ka matlab command pe depend karta hai.** Ek hi akshar alag commands me alag cheez hai. (2) **Capital aur small alag hote hain.**

### `-d`

| Kahan | Matlab |
| --- | --- |
| `docker compose up -d` / `docker run -d` | **d**etached: background me, terminal wapas |
| `psql -d tutorhub` | **d**atabase ka naam |

### `-v`

| Kahan | Matlab |
| --- | --- |
| `docker compose down -v` | **v**olumes bhi hata do (**data jayega**) |
| `docker run -v pgdata:/data` | **v**olume jodna |
| `psql -v ON_ERROR_STOP=1` | psql ka **v**ariable set karo. Is wale ka matlab: SQL me error aaye to wahin ruk jao |

### `-u` aur `-U`

| Flag | Command | Matlab |
| --- | --- | --- |
| `-U tutorhub` (capital) | `psql`, `pg_dump` | Database ka **U**ser |
| `-u root` (small) | `docker exec`, `docker run` | Container ke andar Linux user |

### `-p` aur `-P`

| Flag | Command | Matlab |
| --- | --- | --- |
| `-p 5544:5432` (small) | `docker run` | **p**ublish: host port : container port |
| `-P` (capital) | `docker run` | Saare exposed ports ko random host port pe |
| `-p 5544` | `psql` | **p**ort jis pe DB sun raha hai |
| `-p naam` | `docker compose` | **p**roject ka naam |

### `-h`, `-f`, `-c`, `-i`, `-t`, `-e`

| Flag | Command | Matlab |
| --- | --- | --- |
| `-h localhost` | `psql` | **h**ost (kis machine pe DB hai) |
| `-f file` | `psql` | **f**ile ki SQL chalao |
| `-f file.yml` | `docker compose` | Kaunsi compose file use karni hai (default `docker-compose.yml`) |
| `-c "SQL"` | `psql` | Ek **c**ommand chalao aur nikal jao |
| `-i` | `docker exec` | **i**nteractive: input khula rakho |
| `-t` | `docker exec` | **t**ty: sahi terminal dikhao |
| `-it` | `docker exec` | Dono saath: andar baat-cheet (jaise `psql` me khud SQL type karna) |
| `-e KEY=val` | `docker run/exec` | Environment variable |
| `-T` | `docker compose exec` | tty band (jab output kisi file/pipe me bhejna ho) |

**Thumb rule:** jab bhi shak ho, `<command> --help` chalao. Har command apne flags ki list deta hai (`docker exec --help`, `psql --help`).

---

## 4. Docker Compose commands

**Zaroori:** compose commands us folder se chalao jaha `docker-compose.yml` hai (ya `-f path` do). Naya Docker `docker compose` (space), purana `docker-compose` (hyphen).

| Command | Kaam |
| --- | --- |
| `docker compose up -d` | Banao (agar nahi hai) aur chalao, background me. Ruke hue ko uthata hai |
| `docker compose up -d --build` | Pehle images dobara build karo (Dockerfile badli ho) |
| `docker compose up -d --force-recreate` | Containers zabardasti dobara banao |
| `docker compose ps` | Compose ke containers ki halat |
| `docker compose ps -a` | Band wale bhi |
| `docker compose logs postgres --tail 30` | Ek service ke aakhri 30 log |
| `docker compose logs -f` | Sab ke log live |
| `docker compose stop` | Roko (container rehta hai, data bhi) |
| `docker compose start` | Ruke hue ko chalao |
| `docker compose restart postgres` | Ek service dobara |
| `docker compose down` | Containers aur network hatao. **Volume (data) bachta hai** |
| `docker compose down -v` | Containers + network + **volumes** hatao. **Data jata hai** |
| `docker compose exec postgres psql -U tutorhub -d tutorhub` | Service ke andar command (**service ka naam**, container ka nahi) |
| `docker compose config` | Final compose file dekho (galtiyan/indentation pakadne ke liye) |
| `docker compose pull` | Images ka naya version |

**`docker exec` vs `docker compose exec`:** pehle me **container ka naam** (`tutorhub-postgres`), dusre me **service ka naam** (`postgres`).

**`stop` vs `down`:** `stop` container rakhta hai (bas ruka hua). `down` container hata deta hai. Dono me data (volume) bachta hai, sirf `down -v` me jata hai.

**Reset ki recipe (local test data jayega):**

```powershell
docker compose down -v      # sab mita do
docker compose up -d        # naya shuru, db/migrations ki SQL dobara chalegi
docker compose ps           # postgres "healthy" hone tak ruko
```

---

## 5. `docker-compose.yml` ke har key ka matlab

```yaml
services:                                   # containers ki list
  postgres:                                 # service ka naam (network me hostname bhi yahi banta hai)
    image: pgvector/pgvector:pg16           # kaunsi image (naam:tag). Tag pin karo, "latest" se bacho
    container_name: tutorhub-postgres       # docker exec / docker ps me dikhne wala naam
    restart: unless-stopped                 # Docker restart ke baad apne aap uthe (humne pehle nahi likha tha, isliye band reh gaya)
    environment:                            # container ke andar ke env variables
      POSTGRES_USER: tutorhub
      POSTGRES_PASSWORD: tutorhub_dev_pw    # SIRF pehli baar (khaali volume pe) lagta hai
      POSTGRES_DB: tutorhub
    ports:
      - "5544:5432"                         # laptop:container. Sirf apne laptop se: "127.0.0.1:5544:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data                      # named volume: data bachane ke liye
      - ./db/migrations:/docker-entrypoint-initdb.d:ro       # bind mount: laptop ka folder andar. ":ro" = sirf padho
    healthcheck:                            # "sach me taiyar hai?" ka test
      test: ["CMD-SHELL", "pg_isready -U tutorhub -d tutorhub"]
      interval: 5s                          # har 5 sec
      timeout: 3s                           # 3 sec me jawab na aaye to fail
      retries: 10                           # 10 baar fail to unhealthy

  redis:
    image: redis:7-alpine
    ports:
      - "6380:6379"                         # laptop ka 6379 securelearn-redis ke paas hai, isliye 6380

volumes:                                    # named volumes yahan declare
  pgdata:
```

| Key | Matlab | Dhyan |
| --- | --- | --- |
| `image` | Kaunsi image | `naam:tag`. Tag na do to `latest` |
| `build` | Image khud banao (Dockerfile se) | `build: ./services/auth` |
| `ports` | `"host:container"` | Pehla number laptop ka. Container ka port wahi jo software ka asli port (Postgres 5432) |
| `environment` | Env variables | Ya `env_file: .env` |
| `volumes` | Data/folder jodna | **Named volume** (`pgdata:/path`) data bachata hai. **Bind mount** (`./folder:/path`) laptop ka folder dikhata hai |
| `depends_on` | Kaun pehle chale | Sirf start order, taiyari nahi (neeche dekho) |
| `healthcheck` | Taiyari ka test | `healthy` tabhi jab test pass |
| `restart` | Restart policy | `no`, `always`, `unless-stopped`, `on-failure` |
| `networks` | Kaunse network me | Na likho to compose ek default network banata hai |

**`depends_on` ko healthy se jodna** (jab API bhi container me chalegi):

```yaml
  auth:
    depends_on:
      postgres:
        condition: service_healthy     # postgres "healthy" hone par hi auth shuru ho
```

**YAML ke niyam:** indentation (2 space) hi structure hai, tab mat use karo. `#` comment. `- item` list ka item. Galat ho to `docker compose config` batata hai.

---

## 6. psql (Postgres ka SQL tool)

### Judne ke teen tareeke

```powershell
# 1. Container ke andar se (sabse aasaan, port/password ki zaroorat nahi)
docker exec -it tutorhub-postgres psql -U tutorhub -d tutorhub

# 2. Laptop se (psql install ho to): host, port, user, db. Password poochega: tutorhub_dev_pw
psql -h localhost -p 5544 -U tutorhub -d tutorhub

# 3. Ek hi command chalake nikal jao
docker exec tutorhub-postgres psql -U tutorhub -d tutorhub -c "SELECT count(*) FROM users;"
```

**Yaad rakho (humne yahin galti ki thi):** `docker exec ... psql -U tutorhub` container ke **andar** bina password ke chal jata hai (local connection). Isse **password sahi hone ka saboot nahi** milta. Password test hamesha **TCP se**, laptop ke port se ya Node se, karo.

### psql ke flags

| Flag | Matlab | Udaharan |
| --- | --- | --- |
| `-h` | host | `-h localhost` |
| `-p` | port | `-p 5544` |
| `-U` | user (capital) | `-U tutorhub` |
| `-d` | database | `-d tutorhub` |
| `-c` | ek command | `-c "SELECT 1"` |
| `-f` | file ki SQL | `-f /tmp/002.sql` |
| `-v var=val` | psql variable | `-v ON_ERROR_STOP=1` (error pe ruko) |
| `-1` | poori file ek transaction me (fail to sab undo) | `psql ... -1 -f file.sql` |
| `-X` | `~/.psqlrc` mat padho (saaf, predictable) | scripts me |
| `-t -A` | sirf data, bina header/alignment | script me output lena ho to |

### psql ke andar ke `\` commands (SQL nahi, psql ke apne)

| Command | Kaam |
| --- | --- |
| `\dt` | Tables ki list |
| `\d users` | `users` table ka structure (columns, index, constraint) |
| `\d+ users` | Aur detail |
| `\l` | Databases ki list |
| `\du` | Users/roles ki list |
| `\di` | Indexes |
| `\dT` | Types (enum) |
| `\c dbname` | Doosre database pe jao |
| `\x` | Expanded display on/off (lambi row padhne ke liye) |
| `\timing` | Har query ka time dikhao |
| `\i file.sql` | Andar se file chalao |
| `\q` | Bahar niklo |
| `\?` | Saari `\` commands ki madad |

### Kaam ki SQL (debugging ke liye)

```sql
SELECT id, email, role FROM users;
SELECT left(token_hash, 8) AS hash, revoked_at IS NOT NULL AS revoked FROM refresh_tokens;
SELECT status, count(*) FROM attendance GROUP BY status;
SELECT * FROM fee_payments;
EXPLAIN ANALYZE SELECT * FROM attendance WHERE batch_id = '...' AND att_date = '2026-12-03';   -- query ka plan, index use hua ya nahi
```

---

## 7. Networking: `localhost` ka sabse bada jaal

**Container ke andar `localhost` ka matlab "wahi container khud" hota hai, tumhara laptop nahi.**

| API kahan chal rahi hai | DB ka host | DB ka port | Kyu |
| --- | --- | --- | --- |
| **Laptop pe** (`npm run dev`, abhi jaisa) | `localhost` | **5544** | Compose ne container ka 5432 laptop ke 5544 pe publish kiya |
| **Container me** (Phase 10) | **`postgres`** (service ka naam) | **5432** | Compose ka network service ke naam ko DNS bana deta hai. Container-to-container me publish kiya hua port nahi, asli port |

```text
Laptop -> localhost:5544 ----publish----> postgres container:5432
auth container -> postgres:5432  (seedha, compose network ke andar, 5544 ka koi role nahi)
```

Isi liye `.env` ka `DATABASE_URL` environment ke hisaab se badalta hai:

```text
Laptop pe:       postgres://tutorhub:tutorhub_dev_pw@localhost:5544/tutorhub
Container ke andar: postgres://tutorhub:tutorhub_dev_pw@postgres:5432/tutorhub
```

**Bahut common interview bug:** "API container me `ECONNREFUSED 127.0.0.1:5432`" matlab usne `localhost` likha, `postgres` likhna tha.

**Port conflict ki kahani (humare saath):** ek port pe do container nahi chal sakte. Tumhare laptop pe `securelearn-postgres` ne 5433, `securelearn-redis` ne 6379 le rakha hai. Isliye humne 5544 aur Redis ke liye 6380 chuna. Kaun sa port kis ke paas hai:

```powershell
docker ps --format "table {{.Names}}\t{{.Ports}}"
Get-NetTCPConnection -LocalPort 5544 -State Listen | ForEach-Object { (Get-Process -Id $_.OwningProcess).ProcessName }
```

---

## 8. Volumes aur data

| Type | Kaise likhte hain | Kab |
| --- | --- | --- |
| **Named volume** | `pgdata:/var/lib/postgresql/data` | Database ka data (Docker sambhalta hai) |
| **Bind mount** | `./db/migrations:/docker-entrypoint-initdb.d:ro` | Laptop ke folder/file ko container me dikhana (config, code) |
| **Anonymous volume** | `/var/lib/...` (naam nahi) | Bachna chahiye, naam ke bina jaldi kho jata hai |

**Teen cheezein jo har baar yaad rakhni hain:**

1. Container hatane se **volume nahi jata**. Volume sirf `down -v` / `docker volume rm` se jata hai.
2. `POSTGRES_PASSWORD` aur `initdb.d` ki SQL **sirf khaali volume pe** chalti hain. Baad me badlav ke liye `down -v`, ya migration ko `psql -f` se haath se chalao.
3. Volume me data hai to naya container usi data ko dekhta hai (isi liye password purana rehta hai).

### Backup aur restore (PowerShell me safe tareeka)

PowerShell 5.1 me `>` redirect file ko UTF-16 me likhta hai aur dump kharab ho sakta hai. Isliye file container ke andar banao aur `docker cp` se bahar nikalo:

```powershell
# Backup
docker exec tutorhub-postgres pg_dump -U tutorhub -d tutorhub -f /tmp/backup.sql
docker cp tutorhub-postgres:/tmp/backup.sql ./backup.sql

# Restore (khaali database me)
docker cp ./backup.sql tutorhub-postgres:/tmp/backup.sql
docker exec tutorhub-postgres psql -U tutorhub -d tutorhub -v ON_ERROR_STOP=1 -f /tmp/backup.sql
```

Interview line: "Volume backup nahi hai. Backup alag cheez hai (`pg_dump`, ya AWS RDS me automated snapshots). Volume sirf container ke jaane se bachata hai, disk kharab hone se nahi."

---

## 9. Dockerfile basics (Phase 10 ka preview)

Yeh abhi tumhe nahi chahiye (API laptop pe chal rahi hai), par interview me poochte hain aur Phase 10 (AWS) me zaroori hoga. Neeche ka example maine chalaya nahi hai, concept samajhne ke liye hai.

| Instruction | Matlab |
| --- | --- |
| `FROM node:22-alpine` | Base image. Apne laptop ke Node ka major version milao, `alpine` = chhoti image |
| `WORKDIR /app` | Andar ki working directory |
| `COPY a b` | Laptop se image me file copy |
| `RUN cmd` | **Build ke waqt** command (jaise `npm ci`), result image me save |
| `ENV KEY=val` | Environment variable |
| `EXPOSE 4001` | Document karta hai ki yeh port use hota hai (publish nahi karta, `-p` karta hai) |
| `USER node` | Root se nahi, normal user se chalao (security) |
| `CMD ["node","src/server.js"]` | **Container start hone par** default command |

**`RUN` vs `CMD`:** `RUN` image banate waqt chalta hai, `CMD` container chalate waqt.

**Layer caching:** har instruction ek layer. Jo kam badalta hai (`package.json`, dependencies) **pehle** copy karo, jo roz badalta hai (`src/`) **baad me**. Tab code badalne pe `npm ci` dobara nahi chalega.

```dockerfile
# services/auth/Dockerfile (multi-stage: build wali cheezein final image me nahi jaati)
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev              # sirf production dependencies, lock file se exactly wahi versions

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules   # pichhle stage se sirf node_modules
COPY package.json ./
COPY src ./src
USER node                          # non-root
EXPOSE 4001
CMD ["node", "src/server.js"]      # .env nahi, env variables compose se aayenge
```

```text
# services/auth/.dockerignore  (in files ko image me mat daalo)
node_modules
.env
.git
npm-debug.log
```

```powershell
docker build -t tutorhub-auth ./services/auth     # -t = tag (image ka naam)
```

Compose me API jodna (Phase 10): `build: ./services/auth`, `environment: DATABASE_URL: postgres://tutorhub:tutorhub_dev_pw@postgres:5432/tutorhub` (host `postgres`, port `5432`), `depends_on` with `service_healthy`.

---

## 10. PowerShell vs bash

| Cheez | bash (Mac/Linux/Git Bash) | PowerShell (Windows) |
| --- | --- | --- |
| Line continuation | `\` | `` ` `` (backtick) |
| JSON quote escape | `'{"a":"b"}'` | `Invoke-RestMethod` + `ConvertTo-Json` (backslash escape nahi chalta) |
| Env variable | `export X=1` | `$env:X = "1"` |
| Output file me | `>` (sahi) | `>` UTF-16 de sakta hai, `docker cp` ya `Out-File -Encoding utf8` |
| curl | asli curl | `curl` ek alias hai `Invoke-WebRequest` ka; asli curl ke liye `curl.exe` |
| Folder banana | `mkdir -p a/b` | `New-Item -ItemType Directory a\b -Force` |
| Path | `/` | `\` (Docker ke andar ke path hamesha `/`) |

---

## 11. Troubleshooting (jo humare saath hua + aam)

| Symptom | Wajah | Check / Fix |
| --- | --- | --- |
| `Error response from daemon: container ... is not running` | Container band hai (Docker restart ke baad) | `docker ps -a`, phir `docker compose up -d`. Aage ke liye `restart: unless-stopped` |
| `docker compose ps` me service gayab | Container start hote hi band | `docker compose ps -a`, `docker compose logs <service> --tail 30` |
| `port is already allocated` / `address already in use` | Us port pe koi aur | `docker ps --format "table {{.Names}}\t{{.Ports}}"`, `Get-NetTCPConnection -LocalPort <port>`, compose me naya host port |
| App `password authentication failed` (`28P01`) | Galat Postgres se baat ya volume me purana password | Port kiske paas hai dekho; `down -v` + `up -d`; password TCP se test karo |
| `relation "x" does not exist` | Migration chali nahi (volume khaali nahi tha) | `psql -f` se haath se, ya `down -v` + `up -d` |
| Postgres `unhealthy` | DB abhi start ho raha ya crash | `docker compose logs postgres`, healthcheck ka `interval/retries` |
| `ECONNREFUSED 127.0.0.1:5544` | DB nahi chal raha ya port galat | `docker compose ps`, `.env` ka port |
| API container me `ECONNREFUSED 127.0.0.1:5432` | `localhost` likha, service ka naam chahiye | `postgres:5432` |
| Compose file ka error | YAML indentation | `docker compose config` |
| Data kho gaya | `down -v` chala diya | Backup (`pg_dump`) rakho. Volume mitne ke baad wapas nahi aata |
| Dusre projects ke containers chhed diye | `prune -a --volumes` | Aise commands se pehle `docker ps -a`, `docker volume ls` |

**Layer by layer elimination (hamesha isi order):**

```powershell
docker compose ps -a                          # 1. Kaun chal raha, kaun band?
docker compose logs postgres --tail 30        # 2. Band hua to kyu?
docker ps --format "table {{.Names}}\t{{.Ports}}"   # 3. Port pe kaun? (dusre projects bhi)
docker exec tutorhub-postgres psql -U tutorhub -d tutorhub -c "\dt"   # 4. Andar tables hain?
# 5. Node se connect (password asli test): services\auth folder se
node --env-file=../../.env -e "import('pg').then(async ({default:pg})=>{const c=new pg.Client({connectionString:process.env.DATABASE_URL});await c.connect();console.log((await c.query('select current_user')).rows);await c.end()})"
```

---

## 12. Interview Q&A

**Q1. Image, container, volume me farq?**
Image taiyar template (sirf padhne layak). Container uska chalta roop. Volume container ke bahar rakha data jo container hatne par bhi bachta hai.

**Q2. Container aur VM me farq?**
VM poora OS leke chalta hai (bhaari, minute me start). Container host ka kernel share karta hai, sirf process aur files alag, isliye halka aur second me start.

**Q3. `docker compose down` aur `down -v` me farq?**
`down` containers aur network hatata hai, volume (data) rakhta hai. `down -v` volume bhi hata deta hai, yaani database ka data jata hai.

**Q4. `docker stop` aur `docker kill` me farq?**
`stop` SIGTERM bhejta hai (graceful shutdown ka mauka), 10 sec baad SIGKILL. `kill` seedha SIGKILL. Isliye humne app me SIGTERM handle kiya.

**Q5. Port mapping `5544:5432` ka matlab?**
Laptop ke 5544 pe aane wala traffic container ke andar 5432 pe jata hai. Pehla host ka, doosra container ka. Container ke andar ka port software ka asli port hota hai.

**Q6. Container ke andar `localhost` ka kya matlab hai?**
Wahi container khud, host nahi. Isliye container-to-container baat me service ka naam (`postgres`) aur asli port (5432) use hota hai, `localhost:5544` nahi.

**Q7. `depends_on` ka kaam, aur uski limit?**
Sirf start ka order tay karta hai, service "taiyar" hone ka intezaar nahi karta. Taiyari ke liye `healthcheck` ke saath `condition: service_healthy`.

**Q8. Healthcheck kyu zaroori hai?**
`Up` ka matlab sirf process chal raha hai. `healthy` matlab service sach me request le sakti hai. Dusri service tabhi chalaate hain jab dependency healthy ho.

**Q9. Named volume aur bind mount me farq?**
Named volume Docker sambhalta hai, database data ke liye. Bind mount laptop ka folder seedha container me dikhata hai, config ya development code ke liye.

**Q10. Postgres ka password compose me badla par asar nahi hua. Kyu?**
`POSTGRES_PASSWORD` aur `initdb.d` ki SQL sirf tab lagti hain jab data volume khaali ho. Volume me purana data hai to purana password rehta hai. Fix: `down -v` (data jayega) ya password `ALTER USER` se badlo.

**Q11. `RUN` aur `CMD` me farq?**
`RUN` image banate waqt chalta hai (jaise `npm ci`) aur result image me save hota hai. `CMD` container start hone par default command hai.

**Q12. `CMD` aur `ENTRYPOINT` me farq?**
`ENTRYPOINT` fixed executable hai, `CMD` uske default arguments ya default command jo `docker run` me badli ja sakti hai. Aam Node service me `CMD ["node", "src/server.js"]` kaafi hai.

**Q13. Layer caching kaise kaam karti hai, Dockerfile kaise likhoge?**
Har instruction ek layer, jo badla nahi wo cache se. Isliye kam badalne wala (`package.json`, `npm ci`) pehle aur roz badalne wala `src/` baad me copy karte hain, taaki code badalne par dependencies dobara install na hon.

**Q14. Multi-stage build kyu?**
Build ke tools aur dev dependencies final image me nahi jaate, image chhoti aur surakshit (kam attack surface).

**Q15. Container root se kyu nahi chalana chahiye?**
Container me vulnerability mili to attacker ko root milta. `USER node` jaise non-root user se nuksaan sirf utna jitni us user ki ijazat.

**Q16. Container ke andar ki file bahar kaise nikaalte ho / andar kaise bhejte ho?**
`docker cp`. Ya `volumes` se bind mount.

**Q17. Container ko restart ke baad apne aap kaise uthayein?**
`restart: unless-stopped` (compose) ya `--restart unless-stopped` (`docker run`).

**Q18. Secrets Docker me kaise rakhte ho?**
`.env` git me nahi. Image me kabhi nahi (`.dockerignore`). Production me AWS Secrets Manager / SSM Parameter Store, ECS task me inject. Compose me `environment`/`env_file` sirf local ke liye.

**Q19. Database ko container me production me chalana chahiye?**
Aam taur par nahi. Production me managed service (AWS RDS) jo backup, failover, patching khud karta hai. Container me DB local dev aur testing ke liye acha hai.

**Q20. "Mere container me chal raha hai par browser me khulta nahi." Kya check karoge?**
Port publish hua (`-p`/`ports`)? App `0.0.0.0` pe sun raha hai ya sirf `127.0.0.1` pe (container ke andar `127.0.0.1` bahar se nahi dikhta)? Firewall? Sahi host port?

**Q21. Do containers aapas me kaise baat karte hain?**
Same compose network me. Docker ka DNS service ke naam ko IP me badal deta hai (`postgres:5432`).

**Q22. Production debugging, container crash ho raha hai. Steps?**
`docker ps -a` (status/exit code), `docker logs`, `docker inspect` (env, mounts), ek-ek layer elimination (network, port, config, dependency, data), phir fix. Andaza nahi.

**Q23. Docker Compose aur Kubernetes/ECS me farq?**
Compose ek machine pe kai containers (dev/chhote setups). Kubernetes/ECS kai machines pe containers chalate hain, scaling, self-healing, rolling deploy. Hum Phase 10 me ECS use karenge.

**Q24. `docker exec` aur `docker run` me farq?**
`run` naya container banakar command chalata hai. `exec` pehle se chalte container ke andar command chalata hai.

**Q25. Image tag `latest` kyu avoid karte hain?**
`latest` badalta rehta hai, aaj ka build kal alag ban sakta hai. Version pin karo (`postgres:16`), reproducible build.

---

## 13. Bina dekhe likho (self-test)

- [ ] 1. Image, container, volume, network ek line me.
- [ ] 2. `docker compose up -d` ke `-d` ka matlab, aur `psql -d` ka matlab.
- [ ] 3. `-v` ke teen matlab (compose down, docker run, psql).
- [ ] 4. `-u` aur `-U` me farq.
- [ ] 5. `docker exec -it tutorhub-postgres psql -U tutorhub -d tutorhub` har hissa samjhao.
- [ ] 6. `docker cp` ka format likho, dono direction.
- [ ] 7. Port mapping `5544:5432`, aur container ke andar se DB ka host/port kya hoga?
- [ ] 8. `down` aur `down -v` me farq, aur kab kaun sa.
- [ ] 9. Postgres container ka compose block bina dekhe likho (image, env, ports, volumes, healthcheck).
- [ ] 10. Container "is not running" aaye to kya karoge (3 step)?
- [ ] 11. Password `28P01` aaye to 5 check order me.
- [ ] 12. Node ka Dockerfile likho (layer caching ke saath).
- [ ] 13. Backup aur restore ke commands (PowerShell safe tareeka).
- [ ] 14. `localhost` container ke andar kyu galat hai, kya likhoge?
- [ ] 15. Interview me 2 minute me bolo: "Docker se humne dev environment kaise standardize kiya."
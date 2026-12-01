# QUICKSTART — Orders & KDS Frontend

- [English Version](#english-version)
- [Versión en Español](#versión-en-español)

---

## English Version

Quick reference for the CI/CD standard required by the course.
Full setup instructions are in [README.md](README.md); the contributing
workflow is in [docs/CONTRIBUTING_Frontend.md](docs/CONTRIBUTING_Frontend.md).
Docker setup (standard single image + optional dual-remote `cocinaApp` build)
is in [docs/GUIA_DOCKER.md](docs/GUIA_DOCKER.md).

---

### §1 — Repository prerequisites

Before the CI/CD pipeline can run successfully, a maintainer must configure
the following once per repository.

#### 1.1 GitHub Actions permissions

`Settings → Actions → General → Workflow permissions`

Select **Read and write permissions** and save. This is required by the
`build-and-push` job in `ci.yml`, which publishes images to GHCR and needs
`packages: write`.

#### 1.2 Secrets

`Settings → Secrets and variables → Actions → New repository secret`

| Secret name | Where to get it | Required by |
|---|---|---|
| `SONAR_TOKEN` | SonarCloud → My Account → Security → Generate Token (type: **User Token**) | `sonarcloud` job |
| `DISCORD_WEBHOOK_ALERTS` | Discord → Channel Settings → Integrations → Webhooks → Copy URL (Alerts channel) | `notify-on-failure` job and release failure alerts |
| `DISCORD_WEBHOOK_REPORTS` | Discord → Channel Settings → Integrations → Webhooks → Copy URL (Reports channel) | `e2e` (Playwright) and `zap-baseline` jobs |
| `DISCORD_WEBHOOK_RELEASES` | Discord → Channel Settings → Integrations → Webhooks → Copy URL (Releases channel) | `build-and-push` job (Docker image release notifications) |

`GITHUB_TOKEN` is injected automatically by GitHub Actions — **do not create it**.

---

### §2 — Branch protection

Branch protection is configured in `Settings → Branches` (or Rulesets) for
**both** `develop` and `main`. The full rule set is documented in
[docs/CONTRIBUTING_Frontend.md](docs/CONTRIBUTING_Frontend.md).

Summary:

| Rule | `develop` | `main` |
|---|:---:|:---:|
| Require PR before merge | ✅ | ✅ |
| Required approvals | ≥ 1 | ≥ 1 |
| Dismiss stale approvals on new commits | ✅ | ✅ |
| Require resolved conversations | ✅ | ✅ |
| Require status checks (CI green) | ✅ | ✅ |
| Require branch up to date | ✅ | ✅ |
| No direct push, no force push | ✅ | ✅ |
| No branch deletion | ✅ | ✅ |
| Merge method | Squash only | Merge commit only |

**Required status checks** — job names to add in the selector:

```
lint-and-types
build-federation
unit-tests
sonarcloud
e2e
a11y
zap-baseline
```

> **Note:** Status check names only appear in GitHub's selector after the
> workflow has run at least once on that branch. Mark them after
> TASK-02 completes its first successful run.

Also enable **Automatically delete head branches** in
`Settings → General → Pull Requests`.

---

### §3 — CI workflow overview

File: `.github/workflows/ci.yml`

```
push/PR to develop or main
        │
        ├─ validate-pr          (PR only) — branch name + Conventional Commits title
        └─ lint-and-types       — gitleaks, ESLint, tsc --noEmit
                │
                └─ build-federation — pnpm run build (uploads federation-dist)
                        │
                        ├─ unit-tests   — pnpm run test:coverage → sonarcloud
                        ├─ e2e          — Playwright (Chromium + WebKit)
                        ├─ a11y         — axe-core via Playwright
                        └─ zap-baseline — OWASP ZAP baseline on preview (:4173)

Runs after any failure:
        notify-on-failure       — Discord webhook alert

Runs only on push to main (after all checks pass):
        build-and-push          — Docker image → ghcr.io, Discord notification
```

---

### §4 — Diagnosing a failing job

1. Go to **Actions** (tab at the top of the repository).
2. Click the failing workflow run.
3. Click the red ❌ job name in the left panel.
4. Expand the failing step to read the log.
5. For coverage and test reports: scroll to the bottom of the run page and
   open the **Artifacts** section. Download `unit-test-results` and open
   `coverage/index.html` in a browser for a line-by-line coverage view.

Common failures and fixes:

| Symptom | Likely cause | Fix |
|---|---|---|
| `ESLint` fails | Rule violation | Run `pnpm run lint --fix` locally |
| `tsc --noEmit` fails | Type error or missing type | Run `pnpm exec tsc --noEmit` locally and add proper types |
| `vitest` fails | Test assertion or missing `dist/` | Run `pnpm run build && pnpm run test:unit` locally |
| SonarCloud Quality Gate fails | Coverage < 85 % or new issues | Check the SonarCloud dashboard |
| `gitleaks` fails | Secret detected in a commit | Rotate the secret; see `docs/CONTRIBUTING_Frontend.md` |
| `build-federation` fails | `vite build` error | Run `pnpm run build` and `pnpm run build:cocina` locally |
| `e2e` fails | Component or route broken | Run `pnpm run test:e2e` locally with `--headed` |
| `zap-baseline` fails (MEDIUM+) | Security issue in headers/app | Check `.zap/rules.tsv` and `vite.config.ts` headers |

---

### §5 — Machine requirements (install once per developer)

Every team member needs the tools below **before** running the setup steps.

#### 5.1 Required software

| Tool | Minimum version | Used for | Download |
|---|---|---|---|
| **Git** | 2.40+ | Clone, branches, commits | https://git-scm.com/downloads |
| **Docker Desktop** (includes Compose v2) | Docker 24+ | Backend services (`orders-backend`) and optional Nginx container build | https://www.docker.com/products/docker-desktop |
| **Node.js** | 24 LTS | JavaScript runtime for pnpm, Vite, Vitest, Playwright | https://nodejs.org |
| **pnpm** | 9+ (pinned `9.15.9` via Corepack/`packageManager`) | Package manager | `corepack enable` or `npm install -g pnpm@9.15.9` |
| **VS Code** (recommended) | — | Editor with TypeScript and ESLint integration | https://code.visualstudio.com |

> You do **not** need Python or PostgreSQL to run unit/E2E tests against MSW/Playwright mocks. To test real end-to-end flows, run `orders-backend` locally or in Docker (see §7).

#### 5.2 VS Code extensions (recommended)

| Extension | ID | Purpose |
|---|---|---|
| ESLint | `dbaeumer.vscode-eslint` | Lint errors in-editor |
| Prettier | `esbenp.prettier-vscode` | Auto-format on save |
| SonarLint | `SonarSource.sonarlint-vscode` | Live quality issues |
| Tailwind CSS IntelliSense | `bradlc.vscode-tailwindcss` | Autocomplete for Tailwind classes |
| Playwright Test for VS Code | `ms-playwright.playwright` | Run/debug E2E tests in-editor |

#### 5.3 Windows-specific notes

1. Docker Desktop requires **WSL 2**. If prompted, run in an administrator PowerShell and restart:
   ```powershell
   wsl --install
   ```
2. If PowerShell blocks scripts, run once per machine:
   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
   ```

#### 5.4 Verify the installation

```powershell
git --version           # 2.40 or newer
node --version          # v24.x
pnpm --version          # 9.x (pinned 9.15.9)
docker --version        # Docker version 24 or newer (needed for backend/container testing)
```

#### 5.5 Ports that must be free

| Port | Service |
|---|---|
| `3000` | `Auth-Frontend` Shell host (or optional `-p 3000:8080` standalone Docker port mapping) |
| `5177` | `ordenesApp` Vite dev / preview / default Docker container port (`http://localhost:5177`) |
| `5179` | `cocinaApp` Vite dev / preview / Docker container port (`http://localhost:5179`) |
| `8000` | `orders-backend` / Kong API Gateway (`REST` + `WebSocket`) |
| `4173` | Optional CI `zap-baseline` and Playwright production bundle preview port |

---

### §6 — Local development

#### 6.1 First-time setup (run once after cloning)

The bootstrap script verifies Node.js 24+ and pnpm, installs dependencies with `--frozen-lockfile`, installs Playwright Chromium + WebKit browsers, and creates `.env.local` from `.env.example`.

**Windows PowerShell:**

```powershell
git clone https://github.com/FMAT-Restaurant/OrdersKDS-Frontend.git
cd OrdersKDS-Frontend
.\scripts\bootstrap.ps1
```

**macOS / Linux:**

```bash
git clone https://github.com/FMAT-Restaurant/OrdersKDS-Frontend.git
cd OrdersKDS-Frontend
bash scripts/bootstrap.sh
```

`.env.example` already configures `auto` mode (`VITE_API_BASE_URL=auto`, `VITE_WS_URL=auto`), which resolves automatically to `http://<current-host>:8000/api/v1/orders` (for `ordenesApp`) or `/api/v1/kitchen` (for `cocinaApp`).

Start the dev server:

```bash
pnpm dev
# Available at http://localhost:5177
```

#### 6.2 Daily routine

No virtual environment activation is needed:

```bash
git pull --rebase origin develop
pnpm install --frozen-lockfile
pnpm dev
```

| Quick reference | Command |
|---|---|
| Start dev server (`ordenesApp`, port `5177`) | `pnpm dev` |
| Build `ordenesApp` (`dist/`) | `pnpm run build` |
| Build `cocinaApp` (`dist-cocina/`) | `pnpm run build:cocina` |
| Build + preview `ordenesApp` (`:5177`) | `pnpm run dev:federation` |
| Build + preview `cocinaApp` (`:5179`) | `pnpm run dev:federation:cocina` |
| Run unit tests | `pnpm run test:unit` |
| Run unit tests with coverage | `pnpm run test:coverage` |
| Run E2E tests (Chromium + WebKit) | `pnpm run test:e2e` |
| Run accessibility tests (`axe-core`) | `pnpm run test:a11y` |
| Lint | `pnpm run lint` |
| Type check | `pnpm exec tsc --noEmit` |

#### 6.3 After a dependency update

If `pnpm-lock.yaml` changed after a `git pull`, run `pnpm install` (without `--frozen-lockfile` only when you are updating dependencies) and commit the lockfile if you added the package.

#### 6.4 Working without the backend (Dev Sandbox & MSW)

- **Automated tests (Vitest / Playwright):** MSW handlers and fixtures live in `tests/mocks/` and `e2e/fixtures/`.
- **Interactive local sandbox:** When running `pnpm dev` (`import.meta.env.DEV === true`) without a session in `localStorage`, `DevSandboxApp` (`src/DevSandboxApp.tsx` + `src/features/dev-sandbox/mockSandboxFetch.ts`) supports both in-memory simulated flows (`Simulación UI` / `KDS: Memoria Compartida`) and **Backend Real** mode with role/view switching (`Admin`, `Chef`, `Cocinero`, `Mesero`). In **Backend Real** mode, Vite's dev middleware (`/__dev/token` in `vite.config.ts`) automatically signs real HS256 JWTs (including `iss: "urn:fmat:restaurant:auth"` and `aud: "urn:fmat:restaurant"` for Kong) by reading `JWT_SECRET` from `.env.local`, `.env`, or `../orders-backend/.env`, and exposes the **`Integración Sala`** bar to set/regenerate `Session ID` and `Waiter ID (UUID v4)` without touching `localStorage`. It only falls back to an unsigned `.devsignature` token (which the real backend rejects with `401`) if no `JWT_SECRET` is present in any of those files.

#### 6.5 Testing Module Federation remotes (`ordenesApp` & `cocinaApp`)

With `@originjs/vite-plugin-federation`, `remoteEntry.js` is emitted during build:

```bash
# Terminal 1 — Waiter / Orders remote (ordenesApp on :5177)
pnpm run dev:federation
# Exposed at: http://localhost:5177/assets/remoteEntry.js

# Terminal 2 — Kitchen remote (cocinaApp on :5179)
pnpm run dev:federation:cocina
# Exposed at: http://localhost:5179/assets/remoteEntry.js
```

#### 6.6 Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `pnpm install` fails with lockfile mismatch | `package.json` changed | Run `pnpm install` |
| `css-scoping.test.ts` fails during `test:unit` | `dist/` has not been built yet | Run `pnpm run build` before `pnpm run test:unit` |
| `pnpm preview` — port `5177` or `5179` in use | Another Vite server running | Stop the conflicting process (`strictPort: true`) |
| `remoteEntry.js` returns 404 | Bundle not built | Run `pnpm run dev:federation` or `pnpm run dev:federation:cocina` |
| Playwright browsers missing | Bootstrap not run | Run `pnpm exec playwright install --with-deps chromium webkit` |

---

### §7 — Exact Step-by-Step Joint Testing Guide (Frontend + `orders-backend` + Docker)

To test real end-to-end flows (real PostgreSQL persistence, Redis catalog, RabbitMQ Saga events, and live WebSocket push), run **`orders-backend`** and **`orders-frontend`** together.

#### Step 0 — Optional: Build and Run the Frontend Docker Container

In normal local or standalone Docker usage, you only need **1 single Docker image** (`orders-frontend:latest`). The [`Dockerfile`](Dockerfile) builds with `node:24-alpine` (Corepack + `pnpm@9.15.9`) and serves via `nginxinc/nginx-unprivileged:alpine` on unprivileged port `8080` using [`nginx.conf`](nginx.conf) (strict production CSP without `'unsafe-inline'`/`'unsafe-eval'` and an explicit CORS origin allowlist covering `localhost`/`127.0.0.1` ports `3000`, `4173`, `5173`–`5179`, and `8000` — no wildcard `*`). That single image already bundles all **5 modules** (`./App`, `./KdsApp`, `./OrderTicketWidget`, `./ReadyOrdersAlert`, `./IntermediateDishesApp`) so both Waiter and Kitchen views work from one container without conflicting with `orders-backend` containers (`postgres:16-alpine`, `redis:7-alpine`, `rabbitmq:3-management-alpine`).

```powershell
cd C:\path\to\orders-frontend

# 1. Build and run the single frontend image on http://localhost:5177 (or use -p 3000:8080 if mapping to 3000)
docker build --no-cache -t orders-frontend:latest .
docker rm -f orders-frontend 2>$null
docker run -d --name orders-frontend -p 5177:8080 orders-frontend:latest

# 2. Verify app, strict CSP, explicit CORS, and Module Federation manifest respond 200 OK
curl.exe -I http://localhost:5177/
curl.exe -I -H "Origin: http://localhost:3000" http://localhost:5177/assets/remoteEntry.js
```

> **Production Security Behavior in Docker (`Sesión requerida`) & Initial View:**
> `getStoredSessionUser()` and `getStoredSessionToken()` intentionally return `null` when `!import.meta.env.DEV`. Production Docker builds never read JWTs from `localStorage`, so opening the standalone container directly without **Auth-Frontend Shell** is expected to display **`Sesión requerida`**. To test authenticated flows on the final Docker image, load it inside **Auth-Frontend Shell** (which injects `token`, `tokenProvider`, and `currentUser` in memory via props). Additionally, `ordenesApp` (default `production` build on `:5177`) opens multi-role/`ADMIN` users on **Gestión de Órdenes**, whereas `cocinaApp` (`BUILD_MODE=cocina` on `:5179`) opens directly on **KDS Cocina**.
>
> **Port `5177` Notice (`orders-frontend` Docker vs `pnpm dev`):** Both the `orders-frontend` Docker container and `pnpm dev` bind to host port `5177` (`strictPort: true`). If you started the Docker container in Step 0 and want to run `pnpm dev` in Step 3, run `docker stop orders-frontend` first (leaving `orders-backend` running in Docker on `:8000`).

> [!IMPORTANT]
> **Mandatory Pre-Sprint-Close Verification in Docker:** Use `pnpm dev` (`:5177`) alongside `orders-backend` in Docker for fast daily development and RabbitMQ integration testing. **Before closing any sprint or handing off to Auth/Staging, you must rebuild and verify the final Docker container** (`docker build --no-cache`, `200 OK` on `/` and `/assets/remoteEntry.js`, CSP/CORS headers, `Sesión requerida` gate, and Auth Shell integration) so you do not become biased toward `pnpm dev`-only behavior.

> **Optional / Advanced — Separate `cocinaApp` image (`:5179`, only for 6-module Auth Shell + Kong dual-remote integration `INT-06`/`INT-07`):**
> `vite.config.ts` sets the Module Federation remote name (`ordenesApp` vs `cocinaApp`), initial shell view (`ticket` for `ordenesApp` vs `kds` for `cocinaApp`), and default Kong API prefix (`/api/v1/orders` vs `/api/v1/kitchen`) at build time. Only when integrating with the **Auth Shell + Kong** team setup that explicitly loads two separate remotes (`ordenesApp` on `:5177` and `cocinaApp` on `:5179`), also build the kitchen remote image:
> ```powershell
> docker build --build-arg BUILD_MODE=cocina -t cocina-frontend:latest .
> docker rm -f cocina-frontend 2>$null
> docker run -d --name cocina-frontend -p 5179:8080 cocina-frontend:latest
> curl.exe -I http://localhost:5179/assets/remoteEntry.js
> ```

#### Step 1 — Start `orders-backend` First (Docker or Terminals + Seed Data)

Choose the backend mode matching your test:

- **Option 1A — Local Terminal / Simulated RabbitMQ & Stubs:**
  ```powershell
  cd C:\path\to\orders-backend
  .\.venv\Scripts\Activate.ps1
  python scripts/setup_env.py
  docker compose up -d postgres redis rabbitmq
  alembic upgrade head
  python scripts/seed_demo.py --reset
  uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
  ```
  In **Terminal 2** (`orders-backend`), run `python -m app.workers.run_all` (and optionally `python -m app.stubs.runner` in a 3rd terminal, or start the full 6-container stack via `orders-backend/QUICKSTART.md §8 Mode B`).
- **Option 1B — Backend in Docker Against Real RabbitMQ (CloudAMQP, no local `rabbitmq` or `stubs`):**
  Ensure `orders-backend/.env` contains your real `RABBITMQ_URL`, `RABBITMQ_VHOST`, `RABBITMQ_EXCHANGE`, `SAGA_TIMEOUT_SECONDS=60`, and `JWT_SECRET` (32+ bytes), then run:
  ```powershell
  cd C:\path\to\orders-backend
  docker compose -f docker-compose.yml -f docker-compose.ci.yml up -d postgres redis
  $env:DATABASE_URL="postgresql+asyncpg://ordenes:ordenes@postgres:5432/ordenes"
  $env:REDIS_URL="redis://redis:6379/0"
  docker compose -f docker-compose.yml -f docker-compose.ci.yml up -d --build --no-deps api workers
  docker exec ordenes-api-ci alembic upgrade head
  ```
  From a separate host terminal (without those `$env:` overrides), seed demo data: `python scripts/seed_demo.py --reset` (or pass `--waiter-id <UUIDv4>` when testing live integration with Floor/Sala, which validates strict UUID v4).
  *(Running `pnpm dev` in `:5177` still sends all REST and WebSocket traffic to `orders-backend` on `:8000` in Docker, so `ordenes-workers-ci` publishes and consumes directly on the **real RabbitMQ broker (CloudAMQP)**).*

#### Step 2 — Configure `.env.local` in `orders-frontend` (Terminal 3)

```powershell
cd C:\path\to\orders-frontend

# First time only (if node_modules is not installed yet):
# .\scripts\bootstrap.ps1

# Copy .env.example (must keep VITE_API_BASE_URL=auto and VITE_WS_URL=auto toward :8000)
Copy-Item .env.example .env.local -Force
```

> **How `auto` works (and what to avoid):** `resolveDefaultApiBaseUrl()` and `resolveDefaultWsBaseUrl()` automatically target `http://<host>:8000/api/v1/orders` (`ws://.../api/v1/orders`) in standard mode and `http://<host>:8000/api/v1/kitchen` in `cocina` mode. Always keep `VITE_API_BASE_URL=auto` and `VITE_WS_URL=auto` for local Docker/host runs (do **not** set `VITE_WS_URL=ws://localhost:8000/ws`, which duplicates the path to `/ws/ws/waiter` and causes `403 Forbidden`).

#### Step 3 — Start the Frontend (`pnpm dev`) Against Real `orders-backend`

```powershell
# If the standalone orders-frontend Docker container from Step 0 is running on :5177, stop it first:
docker stop orders-frontend 2>$null

# Development server (HMR) on http://localhost:5177
pnpm dev

# Or serve built Module Federation remote locally:
# pnpm run dev:federation         -> http://localhost:5177
```

**Option A — Automatic dev JWT signing in `DevSandboxApp` (Recommended):**

1. Open `http://localhost:5177` (`pnpm dev`, with no manual session in `localStorage`) and switch the top toggle to **Backend Real (`:8000`)**.
2. Vite's `/__dev/token` middleware automatically signs HS256 JWTs (with `iss` + `aud` for Kong) using `JWT_SECRET` from `.env.local`, `.env`, or `../orders-backend/.env` whenever you switch roles (`Admin`, `Chef`, `Cocinero`, `Mesero`) or user IDs.
3. In **Backend Real** mode, use the **`Integración Sala`** bar directly in the UI to paste or regenerate `Session ID` and `Waiter ID (UUID v4)` (no browser console needed), or use the simulated in-memory mode (`Simulación UI` / `KDS: Memoria Compartida`) when `orders-backend` is offline.

**Option B — Optional manual JWT override via `localStorage`:**

Useful only if you want to bypass `DevSandboxApp` or test a specific token generated externally in `orders-backend`:

1. In `orders-backend`, generate a signed JWT matching `DEFAULT_WAITER_ID` (reads `JWT_SECRET` from `orders-backend/.env`):
   ```powershell
   python scripts/dev_token.py --role admin --user-id 00000000-0000-0000-0000-000000000001
   ```
2. Open `http://localhost:5177`, open **DevTools (`F12`) → Console**, paste the token **without `Bearer `**, and reload:
   ```javascript
   localStorage.setItem('fmat_restaurant_auth_session', JSON.stringify({
     accessToken: '<SIGNED_JWT_WITHOUT_BEARER>',
     user: {
       id: '00000000-0000-0000-0000-000000000001',
       email: 'admin@fmat.local',
       displayName: 'Admin Local',
       roles: ['admin'],
       permissions: ['*']
     }
   }));
   location.reload();
   ```
   *(See [docs/guia_pruebas_token_desarrollo.md](docs/guia_pruebas_token_desarrollo.md) for `chef`, `kitchen`, and `waiter` presets.)*

#### Step 4 — Manual Verification with Seeded Data (`seed_demo.py --reset`)

Each `seed_demo.py` run assigns **new random UUIDv4 IDs** printed in Terminal 1 (`OrderId: <uuid>` and dine-in `SessionId: <uuid>`) and visible in the KDS cards / `GET /orders` by Shift **Folio (`#1`–`#9`)**:

| Folio | Location | Initial Status | Where it appears & what to test |
|---|---|---|---|
| `#1` | **Mesa 5** | `RESERVED` | **Activas** tab in KDS. Click **"Iniciar preparación"** (or press `Enter`) → moves to `IN_PREPARATION`. |
| `#2` | **Mesa 12** | `IN_PREPARATION` | **Activas** tab with live timer. Mark items `READY` (touch or keys `1`–`9`), or test Admin/Chef void dialogs with the virtual keyboard. |
| `#3` | **Mesa 3** | `DELIVERED` | **Entregadas** tab in KDS (`view=delivered`). Test dish redo (`PATCH .../items/{itemId}/redo`) or request bill (`POST .../request-bill`). |
| `#4` | **Mesa 8** | `CREATED` | Draft order in `OrderTicketWidget`. Edit items, confirm (`POST .../confirm`), or cancel (`PATCH .../cancel`). |
| `#5` | **Para llevar** | `CREATED` | Takeaway draft order (`isTakeaway: true`) for testing confirm / RabbitMQ Saga. |
| `#6` | **Mesa 15** | `RESERVED` | Multi-station items (`parrilla` + `fria`) for KDS station selector filtering. |
| `#7` | **Mesa 9** | `REJECTED` | Shows `rejectionDetails` in `OrderTicketWidget` for modification or cancellation. |
| `#8` | **Mesa 11** | `RESERVED` | Reserved > 15 min ago; appears in the **"Caducados"** KDS tab with 10 min grace countdown. |
| `#9` | **Para llevar** | `DELIVERED` | **Entregadas** tab in KDS / `OrderTicketWidget` (`isTakeaway: true`, `dining_session_id: null`). Test takeaway bill closure (`POST .../request-bill` with `sessionId: null`) against Payments (`OBS-02`). |

Reset seeded state with fresh random UUIDv4s at any time from **Terminal 1** (`orders-backend`):
```powershell
python scripts/seed_demo.py --reset
```

Run automated verification suites from **Terminal 3** (`orders-frontend`):
```powershell
pnpm run build
pnpm run test:unit
pnpm run test:e2e
pnpm run test:a11y
```

---
---

## Versión en Español

Referencia rápida para el estándar de CI/CD requerido por el curso.
Las instrucciones completas están en [README.md](README.md); el flujo de contribución está en [docs/CONTRIBUTING_Frontend.md](docs/CONTRIBUTING_Frontend.md).
La configuración Docker (imagen única estándar + build dual opcional para `cocinaApp`) está en [docs/GUIA_DOCKER.md](docs/GUIA_DOCKER.md).

---

### §1 — Requisitos previos del repositorio

Antes de que el pipeline de CI/CD pueda ejecutarse, un mantenedor debe configurar lo siguiente una sola vez por repositorio.

#### 1.1 Permisos de GitHub Actions

`Settings → Actions → General → Workflow permissions`

Selecciona **Read and write permissions** y guarda. Esto es requerido por el job `build-and-push` en `ci.yml`, que publica imágenes a GHCR y necesita `packages: write`.

#### 1.2 Secretos

`Settings → Secrets and variables → Actions → New repository secret`

| Nombre del secreto | Dónde obtenerlo | Requerido por |
|---|---|---|
| `SONAR_TOKEN` | SonarCloud → My Account → Security → Generate Token (tipo: **User Token**) | Job `sonarcloud` |
| `DISCORD_WEBHOOK_ALERTS` | Discord → Ajustes del canal → Integraciones → Webhooks → Copiar URL (Canal de Alertas) | Job `notify-on-failure` y alertas de fallo al empaquetar |
| `DISCORD_WEBHOOK_REPORTS` | Discord → Ajustes del canal → Integraciones → Webhooks → Copiar URL (Canal de Reportes) | Jobs `e2e` (Playwright) y `zap-baseline` |
| `DISCORD_WEBHOOK_RELEASES` | Discord → Ajustes del canal → Integraciones → Webhooks → Copiar URL (Canal de Releases) | Job `build-and-push` (notificación de éxito al empaquetar Docker) |

`GITHUB_TOKEN` es inyectado automáticamente por GitHub Actions — **no lo crees**.

---

### §2 — Protección de ramas

La protección de ramas se configura en `Settings → Branches` para **ambas** ramas `develop` y `main`. Las reglas completas están en [docs/CONTRIBUTING_Frontend.md](docs/CONTRIBUTING_Frontend.md).

Resumen:

| Regla | `develop` | `main` |
|---|:---:|:---:|
| Requerir PR antes del merge | ✅ | ✅ |
| Aprobaciones requeridas | ≥ 1 | ≥ 1 |
| Descartar aprobaciones en nuevos commits | ✅ | ✅ |
| Requerir conversaciones resueltas | ✅ | ✅ |
| Requerir comprobaciones de estado (CI en verde) | ✅ | ✅ |
| Requerir que la rama esté actualizada | ✅ | ✅ |
| Sin direct push, sin force push | ✅ | ✅ |
| Sin borrado de rama | ✅ | ✅ |
| Método de merge | Solo Squash | Solo Merge commit |

**Comprobaciones de estado requeridas** — nombres de jobs a agregar en el selector:

```
lint-and-types
build-federation
unit-tests
sonarcloud
e2e
a11y
zap-baseline
```

> **Nota:** Los nombres de status checks solo aparecen en el selector de GitHub después de que el workflow se ejecute al menos una vez en esa rama. Márcalos después de que TASK-02 complete su primera ejecución exitosa.

Activa también **Automatically delete head branches** en `Settings → General → Pull Requests`.

---

### §3 — Resumen del workflow de CI

Archivo: `.github/workflows/ci.yml`

```
push/PR a develop o main
        │
        ├─ validate-pr          (solo PR) — nombre de rama + título Conventional Commits
        └─ lint-and-types       — gitleaks, ESLint, tsc --noEmit
                │
                └─ build-federation — pnpm run build (sube artefacto federation-dist)
                        │
                        ├─ unit-tests   — pnpm run test:coverage → sonarcloud
                        ├─ e2e          — Playwright (Chromium + WebKit)
                        ├─ a11y         — axe-core vía Playwright
                        └─ zap-baseline — OWASP ZAP baseline contra preview (:4173)

Se ejecuta tras cualquier fallo:
        notify-on-failure       — alerta por webhook de Discord

Se ejecuta solo en push a main (después de que todos los checks pasen):
        build-and-push          — imagen Docker → ghcr.io, notificación a Discord
```

---

### §4 — Diagnóstico de un job fallido

1. Ve a **Actions** (pestaña en la parte superior del repositorio).
2. Haz clic en la ejecución del workflow fallida.
3. Haz clic en el job con ❌ en el panel izquierdo.
4. Expande el step fallido para leer el log.
5. Para cobertura y reportes de pruebas: baja hasta la sección **Artifacts** y descarga `unit-test-results`.

Fallos comunes y soluciones:

| Síntoma | Causa probable | Solución |
|---|---|---|
| `ESLint` falla | Violación de regla | Ejecuta `pnpm run lint --fix` localmente |
| `tsc --noEmit` falla | Error de tipo o `any` | Ejecuta `pnpm exec tsc --noEmit` localmente |
| `vitest` falla | Aserción incorrecta o falta `dist/` | Ejecuta `pnpm run build && pnpm run test:unit` localmente |
| SonarCloud Quality Gate falla | Cobertura < 85 % o nuevos issues | Revisa el dashboard de SonarCloud |
| `gitleaks` falla | Secreto detectado en un commit | Rota el secreto inmediatamente |
| `build-federation` falla | Error de `vite build` | Ejecuta `pnpm run build` y `pnpm run build:cocina` localmente |
| `e2e` falla | Componente o ruta rota | Ejecuta `pnpm run test:e2e` con `--headed` |
| `zap-baseline` falla (MEDIUM+) | Cabeceras o configuración de seguridad | Revisa `.zap/rules.tsv` y `vite.config.ts` |

---

### §5 — Requisitos de la máquina (instalar una sola vez por desarrollador)

#### 5.1 Software requerido

| Herramienta | Versión mínima | Para qué sirve | Descarga |
|---|---|---|---|
| **Git** | 2.40+ | Clonar, ramas, commits | https://git-scm.com/downloads |
| **Docker Desktop** (incluye Compose v2) | Docker 24+ | Servicios de `orders-backend` y empaquetamiento Docker opcional | https://www.docker.com/products/docker-desktop |
| **Node.js** | 24 LTS | Runtime de JavaScript para pnpm, Vite, Vitest, Playwright | https://nodejs.org |
| **pnpm** | 9+ (fijado `9.15.9` vía Corepack/`packageManager`) | Manejador de paquetes | `corepack enable` o `npm install -g pnpm@9.15.9` |
| **VS Code** (recomendado) | — | Editor con integración de TypeScript y ESLint | https://code.visualstudio.com |

> **No necesitas** instalar Python ni PostgreSQL para correr pruebas unitarias o E2E con mocks MSW/Playwright. Para probar flujos reales de punta a punta, levanta `orders-backend` (ver §7).

#### 5.2 Extensiones de VS Code (recomendadas)

| Extensión | ID | Propósito |
|---|---|---|
| ESLint | `dbaeumer.vscode-eslint` | Errores de lint en el editor |
| Prettier | `esbenp.prettier-vscode` | Formateo automático al guardar |
| SonarLint | `SonarSource.sonarlint-vscode` | Problemas de calidad en vivo |
| Tailwind CSS IntelliSense | `bradlc.vscode-tailwindcss` | Autocompletado para clases Tailwind |
| Playwright Test for VS Code | `ms-playwright.playwright` | Ejecutar/depurar tests E2E en el editor |

#### 5.3 Notas específicas de Windows

1. Docker Desktop requiere **WSL 2**. Si lo solicita, ejecuta en PowerShell como administrador y reinicia:
   ```powershell
   wsl --install
   ```
2. Si PowerShell bloquea scripts, ejecuta una vez por máquina:
   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
   ```

#### 5.4 Verificar la instalación

```powershell
git --version           # 2.40 o superior
node --version          # v24.x
pnpm --version          # 9.x (fijado 9.15.9)
docker --version        # Docker version 24 o superior (para backend / contenedores)
```

#### 5.5 Puertos que deben estar libres

| Puerto | Servicio |
|---|---|
| `3000` | Shell `Auth-Frontend` (o mapeo opcional `-p 3000:8080` del contenedor frontend) |
| `5177` | Servidor Vite dev / preview / contenedor Docker estándar de `ordenesApp` (`http://localhost:5177`) |
| `5179` | Servidor Vite dev / preview / contenedor Docker de `cocinaApp` (`http://localhost:5179`) |
| `8000` | `orders-backend` / API Gateway Kong (`REST` + `WebSocket`) |
| `4173` | Puerto temporal usado por `zap-baseline` y pruebas de producción en CI |

---

### §6 — Desarrollo local

#### 6.1 Configuración inicial (ejecutar una sola vez al clonar el repo)

El script de bootstrap verifica Node.js 24+ y pnpm, instala las dependencias con `--frozen-lockfile`, instala los navegadores de Playwright (Chromium y WebKit) y crea `.env.local` desde `.env.example`.

**Windows PowerShell:**

```powershell
git clone https://github.com/FMAT-Restaurant/OrdersKDS-Frontend.git
cd OrdersKDS-Frontend
.\scripts\bootstrap.ps1
```

**macOS / Linux:**

```bash
git clone https://github.com/FMAT-Restaurant/OrdersKDS-Frontend.git
cd OrdersKDS-Frontend
bash scripts/bootstrap.sh
```

`.env.example` ya viene configurado en modo `auto` (`VITE_API_BASE_URL=auto`, `VITE_WS_URL=auto`), resolviendo automáticamente hacia `http://<host-actual>:8000/api/v1/orders` (para `ordenesApp`) o `/api/v1/kitchen` (para `cocinaApp`).

Inicia el servidor de desarrollo:

```bash
pnpm dev
# Disponible en http://localhost:5177
```

#### 6.2 Rutina diaria

No se necesita activar ningún entorno virtual:

```bash
git pull --rebase origin develop
pnpm install --frozen-lockfile
pnpm dev
```

| Referencia rápida | Comando |
|---|---|
| Servidor de desarrollo (`ordenesApp`, puerto `5177`) | `pnpm dev` |
| Compilar `ordenesApp` (`dist/`) | `pnpm run build` |
| Compilar `cocinaApp` (`dist-cocina/`) | `pnpm run build:cocina` |
| Compilar y previsualizar `ordenesApp` (`:5177`) | `pnpm run dev:federation` |
| Compilar y previsualizar `cocinaApp` (`:5179`) | `pnpm run dev:federation:cocina` |
| Pruebas unitarias | `pnpm run test:unit` |
| Pruebas unitarias con cobertura | `pnpm run test:coverage` |
| Pruebas E2E (Chromium + WebKit) | `pnpm run test:e2e` |
| Pruebas de accesibilidad (`axe-core`) | `pnpm run test:a11y` |
| Lint | `pnpm run lint` |
| Verificación de tipos | `pnpm exec tsc --noEmit` |

#### 6.3 Después de actualizar dependencias

Si `pnpm-lock.yaml` cambió tras un `git pull`, ejecuta `pnpm install` (sin `--frozen-lockfile` solo si tú agregaste/actualizaste dependencias) y haz commit del lockfile actualizado.

#### 6.4 Trabajar sin el backend (Sandbox de desarrollo y MSW)

- **Pruebas automatizadas (Vitest / Playwright):** Los handlers y fixtures MSW viven en `tests/mocks/` y `e2e/fixtures/`.
- **Sandbox interactivo local:** Al correr `pnpm dev` (`import.meta.env.DEV === true`) sin sesión en `localStorage`, `DevSandboxApp` (`src/DevSandboxApp.tsx` + `src/features/dev-sandbox/mockSandboxFetch.ts`) soporta tanto flujos simulados en memoria (`Simulación UI` / `KDS: Memoria Compartida`) como el modo **Backend Real** con selector de rol/vista (`Admin`, `Chef`, `Cocinero`, `Mesero`). En modo **Backend Real**, el middleware dev de Vite (`/__dev/token` en `vite.config.ts`) firma automáticamente JWTs HS256 reales (incluyendo `iss: "urn:fmat:restaurant:auth"` y `aud: "urn:fmat:restaurant"` para Kong) leyendo `JWT_SECRET` desde `.env.local`, `.env` o `../orders-backend/.env`, y muestra la barra **`Integración Sala`** para definir/regenerar `Session ID` y `Waiter ID (UUID v4)` sin tocar `localStorage`. Solo recurre a un token sin firmar con `.devsignature` (que el backend real rechaza con `401`) si no existe `JWT_SECRET` en ninguno de esos archivos.

#### 6.5 Probar los remotos de Module Federation (`ordenesApp` y `cocinaApp`)

Con `@originjs/vite-plugin-federation`, `remoteEntry.js` se genera al compilar:

```bash
# Terminal 1 — Remoto de Órdenes / Mesero (ordenesApp en :5177)
pnpm run dev:federation
# Disponible en: http://localhost:5177/assets/remoteEntry.js

# Terminal 2 — Remoto de Cocina (cocinaApp en :5179)
pnpm run dev:federation:cocina
# Disponible en: http://localhost:5179/assets/remoteEntry.js
```

#### 6.6 Problemas frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| `pnpm install` falla por lockfile | `package.json` cambió | Ejecuta `pnpm install` |
| `css-scoping.test.ts` falla en `test:unit` | No se ha generado `dist/` aún | Ejecuta `pnpm run build` antes de `pnpm run test:unit` |
| `pnpm preview` falla por puerto `5177` o `5179` | Otro proceso usa el puerto | Detén el otro proceso (`strictPort: true`) |
| `remoteEntry.js` responde 404 | Bundle no compilado | Ejecuta `pnpm run dev:federation` o `pnpm run dev:federation:cocina` |
| Navegadores de Playwright faltantes | Bootstrap no ejecutado | Ejecuta `pnpm exec playwright install --with-deps chromium webkit` |

---

### §7 — Guía Exacta Paso a Paso para Pruebas en Conjunto (Frontend + `orders-backend` + Docker)

Para probar flujos reales de punta a punta (PostgreSQL real, catálogo en Redis, Saga por RabbitMQ y push WebSocket en vivo), levanta **`orders-backend`** y **`orders-frontend`** siguiendo estos pasos en orden.

#### Paso 0 — Opcional: Empaquetar y Levantar el Contenedor Docker del Frontend (1 sola imagen)

Para uso local o en contenedor independiente solo necesitas **1 única imagen Docker** (`orders-frontend:latest`). El [`Dockerfile`](Dockerfile) multi-etapa compila con `node:24-alpine` (Corepack + `pnpm@9.15.9`) y sirve con `nginxinc/nginx-unprivileged:alpine` en el puerto `8080` usando [`nginx.conf`](nginx.conf) (CSP estricto sin `'unsafe-inline'`/`'unsafe-eval'` y lista explícita CORS para `localhost`/`127.0.0.1` en los puertos `3000`, `4173`, `5173`–`5179` y `8000`, sin comodín `*`). El mismo contenedor incluye los **5 módulos federados** (`./App`, `./KdsApp`, `./OrderTicketWidget`, `./ReadyOrdersAlert`, `./IntermediateDishesApp`) y no entra en conflicto con los contenedores de `orders-backend` (`postgres:16-alpine`, `redis:7-alpine`, `rabbitmq:3-management-alpine`).

```powershell
cd C:\ruta\a\orders-frontend

# 1. Construir y levantar la imagen única en http://localhost:5177 (o -p 3000:8080 si usas puerto 3000)
docker build --no-cache -t orders-frontend:latest .
docker rm -f orders-frontend 2>$null
docker run -d --name orders-frontend -p 5177:8080 orders-frontend:latest

# 2. Verificar app, CSP estricto, CORS explícito y manifiesto de Module Federation (200 OK)
curl.exe -I http://localhost:5177/
curl.exe -I -H "Origin: http://localhost:3000" http://localhost:5177/assets/remoteEntry.js
```

> **Comportamiento de Seguridad en Docker (`Sesión requerida`) y Vista Inicial:**
> `getStoredSessionUser()` y `getStoredSessionToken()` devuelven `null` intencionalmente cuando `!import.meta.env.DEV`. Las compilaciones de producción en Docker nunca leen JWT desde `localStorage`, por lo que abrir el contenedor de forma aislada sin **Auth-Frontend Shell** mostrará correctamente **`Sesión requerida`**. Para probar flujos autenticados sobre la imagen final de Docker, cárgala dentro de **Auth-Frontend Shell** (que inyecta `token`, `tokenProvider` y `currentUser` en memoria por props). Además, `ordenesApp` (build `production` por defecto en `:5177`) abre a usuarios multi-rol/`ADMIN` en **Gestión de Órdenes**, mientras que `cocinaApp` (`BUILD_MODE=cocina` en `:5179`) abre directamente en **KDS Cocina**.
>
> **Aviso de puerto `5177` (Docker `orders-frontend` vs `pnpm dev`):** Tanto el contenedor Docker `orders-frontend` como `pnpm dev` usan el puerto `5177` (`strictPort: true`). Si levantaste el contenedor en el Paso 0 y luego vas a ejecutar `pnpm dev` en el Paso 3, ejecuta antes `docker stop orders-frontend` (manteniendo `orders-backend` encendido en Docker en `:8000`).

> [!IMPORTANT]
> **Verificación Obligatoria en Docker Antes de Cerrar Sprint:** Usa `pnpm dev` (`:5177`) junto con `orders-backend` en Docker para agilizar el desarrollo diario y las pruebas de integración con RabbitMQ. **Antes de cerrar cualquier sprint o entregar cambios para integración con Auth/Staging, debes reconstruir y verificar el contenedor final de Docker** (`docker build --no-cache`, `200 OK` en `/` y `/assets/remoteEntry.js`, cabeceras CSP/CORS, bloqueo `Sesión requerida` e integración con Auth Shell) para evitar sesgos por probar únicamente en `pnpm dev`.

> **Opcional / Avanzado — Segunda imagen separada `cocinaApp` (`:5179`, solo para integración dual con Shell de Auth + Kong `INT-06`/`INT-07`):**
> `vite.config.ts` define en tiempo de compilación el nombre del remoto (`ordenesApp` vs `cocinaApp`), la vista inicial (`ticket` para `ordenesApp` vs `kds` para `cocinaApp`) y el prefijo de API detrás de Kong (`/api/v1/orders` vs `/api/v1/kitchen`). Solo cuando integres con el **Auth Shell + Kong** que consume dos remotos por separado (`ordenesApp` en `:5177` y `cocinaApp` en `:5179`), compila también la imagen de cocina:
> ```powershell
> docker build --build-arg BUILD_MODE=cocina -t cocina-frontend:latest .
> docker rm -f cocina-frontend 2>$null
> docker run -d --name cocina-frontend -p 5179:8080 cocina-frontend:latest
> curl.exe -I http://localhost:5179/assets/remoteEntry.js
> ```

#### Paso 1 — Levantar Primero `orders-backend` (Docker o Terminales + Datos Demo)

Elige la variante de backend según lo que vayas a probar:

- **Opción 1A — Terminal local / RabbitMQ simulado y stubs:**
  ```powershell
  cd C:\ruta\a\orders-backend
  .\.venv\Scripts\Activate.ps1
  python scripts/setup_env.py
  docker compose up -d postgres redis rabbitmq
  alembic upgrade head
  python scripts/seed_demo.py --reset
  uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
  ```
  En **Terminal 2** (`orders-backend`), ejecuta `python -m app.workers.run_all` (y opcionalmente `python -m app.stubs.runner` en una 3ra terminal, o levanta el stack de 6 contenedores siguiendo `orders-backend/QUICKSTART.md §8 Modo B`).
- **Opción 1B — Backend en Docker contra RabbitMQ Real (CloudAMQP, sin `rabbitmq` ni `stubs` locales):**
  Verifica que `orders-backend/.env` tenga configurados `RABBITMQ_URL`, `RABBITMQ_VHOST`, `RABBITMQ_EXCHANGE`, `SAGA_TIMEOUT_SECONDS=60` y `JWT_SECRET` (32+ bytes), y ejecuta:
  ```powershell
  cd C:\ruta\a\orders-backend
  docker compose -f docker-compose.yml -f docker-compose.ci.yml up -d postgres redis
  $env:DATABASE_URL="postgresql+asyncpg://ordenes:ordenes@postgres:5432/ordenes"
  $env:REDIS_URL="redis://redis:6379/0"
  docker compose -f docker-compose.yml -f docker-compose.ci.yml up -d --build --no-deps api workers
  docker exec ordenes-api-ci alembic upgrade head
  ```
  Desde otra terminal del host (sin esos `$env:` activos), siembra los datos demo: `python scripts/seed_demo.py --reset` (o pasa `--waiter-id <UUIDv4>` si vas a probar integración en vivo con Sala/Floor, que valida UUID v4 estricto).
  *(Al levantar `pnpm dev` en `:5177`, todas las peticiones REST y WebSocket siguen yendo a `orders-backend` en `:8000` dentro de Docker, y `ordenes-workers-ci` publica/consume directo en el **RabbitMQ real (CloudAMQP)**).*

#### Paso 2 — Configurar `.env.local` en `orders-frontend` (Terminal 3)

```powershell
cd C:\ruta\a\orders-frontend

# Solo la primera vez (si aún no instalaste dependencias):
# .\scripts\bootstrap.ps1

# Copiar .env.example (debe mantener VITE_API_BASE_URL=auto y VITE_WS_URL=auto hacia :8000)
Copy-Item .env.example .env.local -Force
```

> **Cómo funciona `auto` (y qué evitar):** `resolveDefaultApiBaseUrl()` y `resolveDefaultWsBaseUrl()` apuntan automáticamente a `http://<host-actual>:8000/api/v1/orders` en modo normal y a `http://<host-actual>:8000/api/v1/kitchen` en modo `cocina`. Mantén siempre `VITE_API_BASE_URL=auto` y `VITE_WS_URL=auto` en local (**no** pongas `VITE_WS_URL=ws://localhost:8000/ws`, porque duplica la ruta a `/ws/ws/waiter` y genera `403 Forbidden`).

#### Paso 3 — Levantar el Frontend (`pnpm dev`) Contra `orders-backend` Real

```powershell
# Si el contenedor Docker orders-frontend del Paso 0 está ocupando el puerto :5177, detenlo primero:
docker stop orders-frontend 2>$null

# Servidor de desarrollo (HMR) en http://localhost:5177
pnpm dev

# O servir el remoto compilado de Module Federation:
# pnpm run dev:federation         -> http://localhost:5177
```

**Opción A — Firma automática de JWT en `DevSandboxApp` (Recomendado):**

1. Abre `http://localhost:5177` (`pnpm dev`, sin sesión manual guardada en `localStorage`) y cambia el selector superior a **Backend Real (`:8000`)**.
2. El middleware `/__dev/token` de Vite firma automáticamente JWTs HS256 (con `iss` + `aud` para Kong) leyendo `JWT_SECRET` desde `.env.local`, `.env` o `../orders-backend/.env` cada vez que cambies de rol (`Admin`, `Chef`, `Cocinero`, `Mesero`) o de ID de usuario.
3. En modo **Backend Real**, utiliza la barra **`Integración Sala`** directamente en la UI para pegar o regenerar `Session ID` y `Waiter ID (UUID v4)` sin abrir consola, o cambia a `Simulación UI` / `KDS: Memoria Compartida` para pruebas UI sin backend.

**Opción B — Inyección manual opcional de JWT por `localStorage`:**

Útil solo si deseas omitir `DevSandboxApp` o probar un token específico generado desde `orders-backend`:

1. En `orders-backend`, genera un JWT firmado alineado a `DEFAULT_WAITER_ID` (lee `JWT_SECRET` de `orders-backend/.env`):
   ```powershell
   python scripts/dev_token.py --role admin --user-id 00000000-0000-0000-0000-000000000001
   ```
2. Abre `http://localhost:5177`, abre **DevTools (`F12`) → Console**, pega el token **sin `Bearer `** y recarga:
   ```javascript
   localStorage.setItem('fmat_restaurant_auth_session', JSON.stringify({
     accessToken: '<JWT_FIRMADO_SIN_BEARER>',
     user: {
       id: '00000000-0000-0000-0000-000000000001',
       email: 'admin@fmat.local',
       displayName: 'Admin Local',
       roles: ['admin'],
       permissions: ['*']
     }
   }));
   location.reload();
   ```
   *(Consulta [docs/guia_pruebas_token_desarrollo.md](docs/guia_pruebas_token_desarrollo.md) para ver los valores de `chef`, `kitchen` y `waiter`.)*

#### Paso 4 — Pruebas Manuales con los Datos Sembrados (`seed_demo.py --reset`)

Cada ejecución de `seed_demo.py` genera **UUIDv4 aleatorios nuevos** visibles en la Terminal 1 (`OrderId: <uuid>` y `SessionId: <uuid>` para órdenes en mesa) y en las tarjetas del KDS / `GET /orders` identificados por su **Folio de turno (`#1`–`#9`)**:

| Folio | Mesa | Estado Inicial | Dónde aparece en el KDS / Widget y qué probar |
|---|---|---|---|
| `#1` | **Mesa 5** | `RESERVED` | Pestaña **Activas** del KDS. Pulsa **"Iniciar preparación"** (o `Enter`) → pasa a `IN_PREPARATION`. |
| `#2` | **Mesa 12** | `IN_PREPARATION` | Pestaña **Activas** con cronómetro. Marca ítems `READY` (táctil o teclas `1`–`9`) o prueba diálogos de anulación Admin/Chef con teclado virtual. |
| `#3` | **Mesa 3** | `DELIVERED` | Pestaña **Entregadas** del KDS (`view=delivered`). Prueba rehechura (`PATCH .../items/{itemId}/redo`) o solicitud de cuenta (`POST .../request-bill`). |
| `#4` | **Mesa 8** | `CREATED` | Borrador en `OrderTicketWidget`. Edita platillos, confirma (`POST .../confirm`) o cancela (`PATCH .../cancel`). |
| `#5` | **Para llevar** | `CREATED` | Borrador para llevar (`isTakeaway: true`) para probar confirmación y Saga en RabbitMQ. |
| `#6` | **Mesa 15** | `RESERVED` | Ítems multi-estación (`parrilla` + `fria`) para probar el selector de estación del KDS. |
| `#7` | **Mesa 9** | `REJECTED` | Muestra `rejectionDetails` en `OrderTicketWidget` para modificar ítems o cancelar. |
| `#8` | **Mesa 11** | `RESERVED` | Reservada hace > 15 min; aparece en la pestaña **"Caducados"** del KDS con cuenta regresiva de 10 min de gracia. |
| `#9` | **Para llevar** | `DELIVERED` | Pestaña **Entregadas** del KDS / `OrderTicketWidget` (`isTakeaway: true`, `dining_session_id: null`). Prueba cierre de cuenta para llevar (`POST .../request-bill` con `sessionId: null`) contra Pagos (`OBS-02`). |

Reiniciar los datos (generando nuevos UUIDv4) en cualquier momento desde la **Terminal 1** (`orders-backend`):
```powershell
python scripts/seed_demo.py --reset
```

Ejecutar suites automatizadas desde la **Terminal 3** (`orders-frontend`):
```powershell
pnpm run build
pnpm run test:unit
pnpm run test:e2e
pnpm run test:a11y
```

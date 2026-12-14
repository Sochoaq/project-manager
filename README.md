# Project Manager — Full-Stack Planning & Portfolio Tracking Platform

Full-stack web application for project planning, milestone tracking, and portfolio completion analytics engineered with an **Angular** standalone SPA frontend, a **Node.js / Express** REST API backend, **JWT** authentication (`bcryptjs` + `jsonwebtoken`), and **PostgreSQL** (`pg`).

![Login screen](docs/login.png)

---

## System Architecture

```mermaid
flowchart LR
    A["Angular Standalone SPA (Login & Projects Dashboard)"] -->|"HTTPS / REST + Bearer JWT"| B["Express API Router (/api/auth, /api/projects)"]
    B --> C["JWT Auth Middleware (auth.middleware.js)"]
    C --> D["Controllers (auth.controller.js, project.controller.js)"]
    D --> E["PostgreSQL Pool (pg)"]
```

---

## REST API Contract

### Authentication (`/api/auth`)

| Method | Endpoint | Body | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | `{ email, password }` | Validates email format and password length ($\ge 8$), hashes password via `bcryptjs`, creates account (`201` / `409`). |
| `POST` | `/api/auth/login` | `{ email, password }` | Verifies credentials (`401` on mismatch) and issues a signed `JWT` token (`2h` expiration). |

### Projects (`/api/projects` — Requires `Authorization: Bearer <token>`)

| Method | Endpoint | Body / Query | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/projects` | `?status=PLANNED\|IN_PROGRESS\|COMPLETED` | Lists projects owned by the authenticated user with optional status filtering. |
| `GET` | `/api/projects/stats` | — | Returns portfolio telemetry: `total`, `byStatus`, and `averageProgress` (`0-100`). |
| `POST` | `/api/projects` | `{ title, description, status?, priority?, progress?, targetDate? }` | Creates a project entry with validated status (`PLANNED`, `IN_PROGRESS`, `COMPLETED`) and priority (`LOW`, `MEDIUM`, `HIGH`). |
| `PATCH` | `/api/projects/:id` | `{ title?, description?, status?, priority?, progress?, targetDate? }` | Updates project metadata, status transitions, or completion percentage (`0-100`). |
| `DELETE` | `/api/projects/:id` | — | Deletes a project owned by the authenticated user. |

---

## Security Controls

* Environment secrets (`JWT_SECRET`, PostgreSQL credentials) are loaded exclusively from environment variables via `dotenv`; `backend/.env` is excluded by `.gitignore` and documented in [`backend/.env.example`](backend/.env.example).
* Passwords and password hashes are never logged in server output.
* Registration enforces email format checks and minimum 8-character password strength.
* All `/api/projects/*` routes enforce Bearer JWT verification and per-user ownership isolation.

### Rotating secrets

1. Rename the current `backend/.env` to `backend/.env.old` and run `npm --prefix backend run setup`. It never overwrites an existing file and never prints the values.
2. Set the new `DB_PASSWORD` in PostgreSQL. `\password` asks for it without leaving it in the shell history:
   * Local: `psql -U postgres -c "\password postgres"` (asks for the current password first)
   * Docker: `docker compose --env-file backend/.env exec db psql -U postgres -c "\password postgres"`
3. Restart the API. The new `JWT_SECRET` signs everyone out.

---

## Repository Structure

```text
project-manager/
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── app.js
│       ├── index.js
│       ├── config/db.js
│       ├── controllers/
│       │   ├── auth.controller.js
│       │   └── project.controller.js
│       ├── middlewares/auth.middleware.js
│       └── routes/
│           ├── auth.routes.js
│           └── project.routes.js
└── frontend/
    ├── package.json
    └── src/app/
        ├── pages/login/
        ├── pages/projects/
        └── services/auth.ts
```

---

## Local Setup

Requires a running PostgreSQL with a `project_manager` database. `db/init.sql` is safe to re-run on an existing database.

```bash
# Database schema
psql -U postgres -d project_manager -f db/init.sql

# Backend
cd backend
npm install
npm run setup   # creates backend/.env with new random secrets
npm start

# Frontend (new terminal)
cd frontend
npm install
npm start
```

---

## Containerized Deployment (Docker Compose)

Run the full three-tier stack (`Angular / Nginx Unprivileged` -> `Express API` -> `PostgreSQL 16`) with multi-stage builds, non-root users (`UID 101` / `UID 1000`), and automated healthchecks:

```bash
npm --prefix backend run setup   # only the first time
docker compose --env-file backend/.env up --build
```

* **Web UI (Angular 21 + Unprivileged Nginx):** `http://localhost:4200`
* **REST API & Healthcheck (Node 22 Alpine, read-only rootfs):** `http://localhost:3000/health`
* **Database:** PostgreSQL 16 initialized automatically via [`db/init.sql`](db/init.sql)

The init script only runs on a new volume. If your database was created before the `projects` table existed, apply it once:

```bash
docker compose --env-file backend/.env exec db psql -U postgres -d project_manager -f /docker-entrypoint-initdb.d/01-init.sql
```

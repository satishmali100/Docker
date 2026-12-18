# IoT Monitoring Dashboard

A containerised IoT telemetry dashboard: sensors send temperature and humidity readings to a **FastAPI** backend, the data is stored in **PostgreSQL**, and a **React** dashboard shows it live.

Everything runs in Docker. The database can be a local Postgres container for development or **Azure Database for PostgreSQL – Flexible Server** (PaaS) for the cloud setup. Switching between them takes one line in `docker-compose.yml`.

---

## Features

- **Live dashboard.** Data refreshes every 10 seconds and the header shows a live sync indicator.
- **Summary tiles.** Device count, average temperature, average humidity and active alerts.
- **Device cards.** Each sensor shows its latest reading, a Normal or High temp status badge, a temperature trend sparkline and the time of its last update.
- **Alerts.** Any temperature above **32 °C** is flagged on the card, in the table and in the Alerts tile.
- **Manual ingestion.** A form posts a new reading straight to the database.
- **Device simulator.** A container posts realistic readings for all sensors every 5 seconds.
- **Multi-stage Docker builds** keep the frontend and backend images small.

---

## Architecture

```mermaid
flowchart LR
    SIM[Simulator container] -->|POST /telemetry every 5s| API
    UI[React dashboard<br/>Nginx :3000] -->|GET /devices, /telemetry<br/>every 10s| API[FastAPI backend :8000]
    API --> DB[(PostgreSQL)]
    DB -.- LOCAL[Local: postgres container :5433]
    DB -.- AZURE[Cloud: Azure PostgreSQL<br/>Flexible Server]
```

The browser never talks to the database directly. Only the backend holds the database credentials.

### Containers

The project runs as **4 containers**, all defined in `docker-compose.yml`:

| # | Service | Image / build | Port (host → container) | Role |
|---|---|---|---|---|
| 1 | `db` | `postgres:16-alpine` | `5433 → 5432` | PostgreSQL database. Data is kept in the `pgdata` volume, and `db/init.sql` seeds it on first start |
| 2 | `backend` | `./backend` (multi-stage) | `8000 → 8000` | FastAPI REST API. The only service that talks to the database |
| 3 | `frontend` | `./frontend` (multi-stage) | `3000 → 80` | React dashboard served by Nginx |
| 4 | `simulator` | `./simulator` | none | Posts fake sensor readings to the backend every 5 s |

The containers find each other by service name on the Compose network: the backend connects to `db:5432` and the simulator calls `http://backend:8000`. The `backend` service waits until `db` passes its health check (`pg_isready`) before it starts.

When the backend is switched to Azure PostgreSQL, the `db` container is no longer used and the app runs on 3 containers.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, served by Nginx |
| Backend | Python 3.12, FastAPI, SQLAlchemy, psycopg 3 |
| Database | PostgreSQL 16 (Docker) or Azure Database for PostgreSQL – Flexible Server |
| Simulator | Python (standard library only) |
| Containers | Docker, Docker Compose |
| DB admin | pgAdmin 4 |

---

## Project structure

```
Iot-project/
├── docker-compose.yml        # runs db, backend, frontend, simulator
├── .env.example              # template for the Azure connection string
├── .gitignore
├── backend/
│   ├── Dockerfile            # multi-stage: builder -> slim runtime
│   ├── requirements.txt
│   ├── database.py           # SQLAlchemy engine from DATABASE_URL
│   └── main.py               # API routes
├── frontend/
│   ├── Dockerfile            # multi-stage: Node build -> Nginx
│   ├── package.json
│   ├── vite.config.js
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── App.jsx           # dashboard UI
│       └── App.css           # light dual-tone theme
├── db/
│   └── init.sql              # creates tables and seeds sample data (local DB)
└── simulator/
    ├── Dockerfile
    └── simulator.py          # posts fake sensor readings
```

---

## Quick start (local, everything in Docker)

**Prerequisite:** Docker Desktop installed and running (not paused).

```bash
git clone <your-repo-url>
cd Iot-project
docker compose up --build -d
docker compose ps
```

All four containers (`db`, `backend`, `frontend`, `simulator`) should show `Up`, and `db` should be `(healthy)`.

| What | URL |
|---|---|
| Dashboard | http://localhost:3000 |
| API health check | http://localhost:8000/health |
| Interactive API docs | http://localhost:8000/docs |

On first start, `db/init.sql` creates the tables and inserts 3 devices with 20 historical readings each, so the charts are populated immediately.

### Connect pgAdmin to the local database

| Field | Value |
|---|---|
| Host | `localhost` |
| Port | `5433` |
| Database | `appdb` |
| Username / Password | `postgres` / `postgres` |

> The `postgres/postgres` credentials are for local development only.

---

## Using Azure Database for PostgreSQL (PaaS)

### 1. Create the server

In the Azure Portal, create an **Azure Database for PostgreSQL – Flexible Server** with these settings:

| Setting | Value |
|---|---|
| Workload | Development |
| Compute | Burstable, **Standard_B1ms** |
| Storage | 32 GB, autogrow **off** |
| High availability | Disabled |
| PostgreSQL version | 16 |
| Region | One where B1ms is offered to your subscription (this project uses **South India**) |
| Networking | Public access, **Add current client IP** |
| Data encryption | Service-managed key |

On an Azure free account, B1ms with 32 GB storage is covered by the free monthly allowance for the first 12 months.

To check whether B1ms is available in a region, run this in Cloud Shell:

```bash
az postgres flexible-server list-skus --location southindia -o table | grep -i B1ms
```

### 2. Create the database and tables

Connect with pgAdmin (SSL mode **require**), create a database named `appdb`, then run the SQL in `db/init.sql` in its Query Tool.

### 3. Configure the connection string

```bash
cp .env.example .env
```

Edit `.env`:

```
DATABASE_URL=postgresql://<user>:<password>@<server>.postgres.database.azure.com:5432/appdb?sslmode=require
```

- Special characters in the password must be URL-encoded. For example, `@` becomes `%40` and `#` becomes `%23`.
- `sslmode=require` is mandatory for Azure.
- Never commit `.env`.

### 4. Point the backend at Azure

In `docker-compose.yml`, change the `backend` service like this:

```yaml
    # environment:
    #   DATABASE_URL: postgresql://postgres:postgres@db:5432/appdb
    env_file: .env
```

Then restart:

```bash
docker compose up -d
```

---

## API reference

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Runs `SELECT 1` against the database and returns `{"status":"ok","db":"connected"}` |
| GET | `/devices` | Lists all devices |
| GET | `/telemetry?limit=50` | Latest readings, newest first |
| POST | `/telemetry` | Inserts a reading |

Example `POST /telemetry` body:

```json
{
  "device_id": "dev-001",
  "temperature": 35.5,
  "humidity": 55
}
```

`device_id` must already exist in the `devices` table, because of a foreign key constraint.

---

## Database schema

```sql
devices (
  device_id   VARCHAR(50) PRIMARY KEY,
  name        VARCHAR(100),
  location    VARCHAR(100),
  created_at  TIMESTAMPTZ DEFAULT NOW()
)

telemetry (
  id           BIGSERIAL PRIMARY KEY,
  device_id    VARCHAR(50) REFERENCES devices(device_id),
  temperature  NUMERIC(5,2),
  humidity     NUMERIC(5,2),
  recorded_at  TIMESTAMPTZ DEFAULT NOW()
)
```

Timestamps are stored in UTC. The dashboard displays them in IST (Asia/Kolkata).

---

## Simulator

The `simulator` service posts one reading per device every `INTERVAL` seconds (default 5). The values drift gradually, the way a real sensor's would.

```bash
docker logs -f iot-project-simulator-1   # watch readings
docker compose stop simulator            # pause data generation
docker compose start simulator           # resume
```

The simulator writes about 36 rows a minute. Stop it when you are not using the dashboard.

---

## Multi-stage Docker builds

| Image | Stage 1 | Stage 2 (final image) |
|---|---|---|
| Backend | `python:3.12-slim` installs packages into `/install` | `python:3.12-slim` with only the installed packages and the code |
| Frontend | `node:20-alpine` runs `npm install` and `npm run build` | `nginx:alpine` with only the built `dist/` files |

The final images leave out build tools and `node_modules`. This keeps them small and reduces their attack surface.

---

## Useful commands

```bash
docker compose up --build -d          # build and start everything
docker compose ps                     # container status
docker compose logs backend --tail 30 # backend logs
docker compose up --build -d frontend # rebuild only the frontend
docker compose build --no-cache       # rebuild without the cache
docker compose down                   # stop (data is kept in the pgdata volume)
docker compose down -v                # stop and DELETE local database data
```

---

## Troubleshooting

These are real issues hit while building this project.

| Symptom | Cause | Fix |
|---|---|---|
| `env file ... .env not found` | The file was saved as `,env` instead of `.env` | Rename it to `.env` |
| `Docker Desktop is manually paused` | Docker engine is paused | Whale icon → **Resume** |
| `ModuleNotFoundError: No module named 'psycopg'` | SQLAlchemy 2.1 uses psycopg 3 for `postgresql://` URLs | Use `psycopg[binary]` in `requirements.txt` instead of `psycopg2-binary` |
| Requirements change ignored, build shows `CACHED` | The file was not saved, or the old cache was reused | Save the file, then run `docker compose build --no-cache` |
| `failed to resolve host ...postgres.database.azure.com` | Wrong server name in `DATABASE_URL` | Copy the host from Portal **Overview** or pgAdmin **Properties → Connection** |
| `password authentication failed` | Wrong credentials, or the password is not URL-encoded | Encode special characters (`@` → `%40`) |
| Connection timeout to Azure | Your IP is not in the firewall rules | Portal → server → **Networking** → **Add current client IP** |
| Azure deploy fails with `SkuNotAvailable` | B1ms is not offered in that region for your subscription | Pick another region, after checking it with `list-skus` |
| `GET / 404` in the backend logs | There is no route at `/` | Expected. Use `/health`, `/devices` or `/telemetry` |
| Simulator logs a few `failed` lines on start | The backend was still starting | Expected. The simulator recovers on its own |

---

## Cost hygiene (Azure)

- Keep storage at 32 GB with autogrow off, and run only one B1ms server.
- **Stop** the server from the Portal when it is not in use. Azure restarts a stopped server automatically after 7 days.
- Set a budget alert under **Cost Management → Budgets**.

---

## Roadmap

- [ ] Deploy the frontend and backend to **Azure Container Apps**
- [ ] Add a CI/CD pipeline with GitHub Actions that builds, pushes and deploys on every push
- [ ] Ingest real device data with **Azure IoT Hub** and an Azure Function
- [ ] Use time-based partitioning and archival for the `telemetry` table
- [ ] Add authentication to the API

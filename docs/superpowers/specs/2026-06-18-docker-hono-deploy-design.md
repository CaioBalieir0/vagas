# Docker, Hono API, and GitHub Deploy Design

## Goal

Turn the current TypeScript scraper into a continuously running Hono API, containerize it with Postgres, and deploy it automatically from GitHub Actions on every push to `main`.

## Current Context

The project currently contains a single TypeScript entrypoint, `oracle.ts`, using `pg` and `DATABASE_URL`. It fetches Oracle job listings, optionally persists them to Postgres, prints results, and exits. There is no existing Docker setup, GitHub Actions workflow, or `.env` file.

## Application Design

The scraper logic will be reorganized so it can be called from both scheduled jobs and HTTP handlers. The API will use `hono` on Node.js.

Endpoints:

- `GET /health`: returns API status, database connectivity status, and last run metadata.
- `GET /jobs`: returns persisted jobs from the `oracle_jobs` table.
- `POST /run`: starts a manual scrape run.

The app will prevent concurrent scrape executions. If a scheduled run or manual run is already active, another `POST /run` will return a conflict response instead of starting duplicate work.

## Scheduling

The API container stays alive continuously. An internal scheduler runs the scraper every day at these fixed times:

- `09:00`
- `14:00`
- `19:00`

The scheduler uses timezone `America/Sao_Paulo`. There is no `02:00` execution.

## Environment

Add environment files for local and deploy configuration.

Files:

- `.env`: local defaults without sensitive production secrets.
- `.env.example`: documented example values for required configuration.

Expected variables:

- `PORT`: API port, default `3000`.
- `DATABASE_URL`: Postgres connection string used by the API.
- `POSTGRES_DB`: database name for Docker Compose.
- `POSTGRES_USER`: database user for Docker Compose.
- `POSTGRES_PASSWORD`: database password for Docker Compose.
- `TZ`: timezone, set to `America/Sao_Paulo`.

## Docker Design

Add a production Docker image for the API.

The Dockerfile will:

- Use Node with pnpm via Corepack.
- Install dependencies from `pnpm-lock.yaml`.
- Build TypeScript into `dist`.
- Run the compiled app with `pnpm start` or the equivalent Node command.

Compose files:

- `docker-compose.yml`: local development/runtime with API and Postgres.
- `docker-compose.deploy.yml`: production deploy file using the prebuilt image `caiobalieiro/vagas-api:latest` and a persistent Postgres volume.

The deploy compose file will not build the API on the server. It will only pull the latest API image.

## GitHub Actions Deploy

Create a workflow triggered by push to `main`.

Pipeline steps:

- Check out repository.
- Log in to Docker Hub.
- Build the API image.
- Push tags:
  - `caiobalieiro/vagas-api:latest`
  - `caiobalieiro/vagas-api:<commit-sha>`
- Connect to the server with SSH.
- Ensure deploy directory `/home/ubuntu/.app` exists.
- Upload or refresh deploy files needed by Docker Compose.
- Run `docker compose pull api` on the server.
- Remove old unused Docker images.
- Run `docker compose up -d`.

The server only pulls the latest API image. It does not build application code over SSH.

## Required GitHub Secrets

The workflow will expect these secrets:

- `DOCKERHUB_USERNAME`: Docker Hub username, expected `caiobalieiro`.
- `DOCKERHUB_TOKEN`: Docker Hub access token.
- `SSH_HOST`: deploy server host.
- `SSH_USER`: deploy SSH user, expected `ubuntu`.
- `SSH_PRIVATE_KEY`: private key used by GitHub Actions to access the server.
- `SSH_PORT`: optional SSH port, default `22` if omitted.

## Error Handling and Observability

The API logs scrape start, finish, number of jobs fetched, number of new jobs saved, and errors. Failed scheduled runs do not stop the API process. `/health` exposes enough metadata to confirm whether the service is alive and whether the last run succeeded.

## Testing and Verification

Verification should cover:

- TypeScript build succeeds.
- API starts locally.
- Docker image builds successfully.
- `docker compose` starts API and Postgres.
- `/health` returns success.
- Scheduler configuration targets `09:00`, `14:00`, and `19:00` in `America/Sao_Paulo`.

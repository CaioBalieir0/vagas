# Remove Production Observability Design

## Goal

Remove production observability from the deploy stack while preserving local observability and application metrics code.

## Scope

- Remove Grafana Alloy from `docker-compose.deploy.yml`.
- Remove the inline Alloy config and its persistent volume from production deploy config.
- Stop mounting the Docker socket for production log shipping.
- Remove `GRAFANA_LOKI_*` variables from `.env` and `.env.example` so production containers no longer receive unused observability credentials.
- Keep Docker `json-file` log rotation for `api` and `postgres` so logs remain available through `docker logs`.
- Keep local observability files and services in `docker-compose.yml` unchanged.
- Keep `src/metrics.ts`, `/metrics`, and `prom-client` unchanged.

## Architecture

Production deploy becomes a two-service stack: `api` and `postgres`. The application no longer ships container logs to Grafana Cloud. Runtime logs remain local to the Docker host using the existing log rotation settings.

## Data Flow

Before: Docker container logs flowed through Grafana Alloy to Grafana Cloud Loki.

After: Docker container logs remain on the host and are read with Docker tooling only.

## Error Handling

Removing Alloy eliminates failure modes related to Grafana Cloud credentials, Loki endpoint availability, Alloy resource usage, and Docker socket access. API and Postgres restart policies remain unchanged.

## Verification

Validate that `docker-compose.deploy.yml` parses successfully. Do not run automated tests unless explicitly requested.

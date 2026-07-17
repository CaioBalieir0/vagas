# Prometheus Grafana Observability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Prometheus metrics, structured JSON logging with pino, and Docker-based Prometheus/Grafana monitoring for the Oracle jobs scraper.

**Architecture:** Metrics and logging live in focused modules. `src/index.ts` starts the existing API plus a parallel metrics HTTP server on port `9090`; `src/runner.ts` records per-run scraper metrics; `src/oracle.ts` records per-page API timing and errors.

**Tech Stack:** TypeScript, Node.js 20, prom-client latest, pino, Docker Compose, Prometheus, Grafana, PostgreSQL 16.

---

### File Structure

- Create: `src/logger.ts` for `log(level, event, data)` JSON logging backed by pino.
- Create: `src/metrics.ts` for Prometheus registry, metrics declarations, and `/metrics` server.
- Modify: `src/index.ts` to start and stop metrics server in parallel with the Hono API.
- Modify: `src/runner.ts` to record jobs found, new jobs, last successful run, consecutive empty runs, and structured logs.
- Modify: `src/oracle.ts` to record Oracle API duration/errors and structured logs.
- Modify: `src/scheduler.ts` and `src/email.ts` to replace remaining console calls.
- Modify: `package.json` and `pnpm-lock.yaml` to add `prom-client@latest` and `pino`.
- Modify: `Dockerfile` to use `node:20-alpine` and build TypeScript before running JS.
- Modify: `docker-compose.yml` to define `scraper`, `postgres`, `prometheus`, `grafana`, volumes, and `monitoring` network.
- Create: `prometheus.yml` for scraping `scraper:9090/metrics` every 30 seconds.
- Create: `grafana/provisioning/datasources/prometheus.yml` for the local Prometheus datasource.
- Create: `grafana/provisioning/dashboards/dashboards.yml` and `grafana/provisioning/dashboards/oracle-scraper.json` for the requested panels.

### Task 1: Dependencies

- [ ] Run `pnpm add prom-client@latest pino`.
- [ ] Confirm `package.json` includes `prom-client` and `pino` under dependencies.

### Task 2: Logging

- [ ] Create `src/logger.ts` with a pino-backed `log(level, event, data)` helper that emits `timestamp`, `level`, `event`, and top-level data fields.
- [ ] Replace all `console.log` and `console.error` calls under `src` with `log(...)`.
- [ ] Use stable event names such as `api_listening`, `shutdown_requested`, `scrape_run_started`, `oracle_jobs_page_fetched`, and `email_sent`.

### Task 3: Metrics

- [ ] Create `src/metrics.ts` defining all requested metrics and `startMetricsServer(port = 9090)`.
- [ ] In `src/index.ts`, start the metrics server before the scheduler/API and close it during shutdown.
- [ ] In `src/oracle.ts`, time each `fetch` with `scraper_api_duration_seconds` and increment `scraper_api_errors_total` for non-2xx responses or network errors, using status code labels.
- [ ] In `src/runner.ts`, update job counters and gauges after each run succeeds.
- [ ] Keep `scraper_jobs_filtered_total` defined for future filters; do not invent new senior filtering behavior.

### Task 4: Docker And Prometheus

- [ ] Update `Dockerfile` to `node:20-alpine`, install dependencies, copy source, run `pnpm build`, expose `3000` and `9090`, and run `node dist/src/index.js`.
- [ ] Replace `docker-compose.yml` with `scraper`, `postgres`, `prometheus`, and `grafana` services on the `monitoring` network.
- [ ] Add `prometheus.yml` with one scrape job targeting `scraper:9090` at `/metrics` every `30s`.

### Task 5: Grafana Provisioning

- [ ] Add datasource provisioning pointing at `http://prometheus:9090`.
- [ ] Add dashboard provisioning that loads dashboards from `/etc/grafana/provisioning/dashboards`.
- [ ] Add dashboard JSON with panels for new jobs in 24h, API errors, average Oracle API duration, last successful run timestamp, and consecutive empty runs gauge with visual threshold above 3.

### Task 6: Verification

- [ ] Run `pnpm build`; expected result: TypeScript compilation succeeds.
- [ ] Run `docker compose config`; expected result: Compose config renders successfully.
- [ ] If Docker is available, optionally run `docker compose build scraper`; expected result: scraper image builds successfully.

### Self-Review

- Spec coverage: all requested metrics, pino logging, Docker Compose services, Prometheus scrape config, Dockerfile, and Grafana provisioning are covered.
- Scope: one cohesive observability change; no unrelated refactoring.
- User override: no commits and no git worktree.

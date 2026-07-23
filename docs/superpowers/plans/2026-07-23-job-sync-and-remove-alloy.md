# Job Sync And Remove Alloy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace per-job insert-only persistence with a transactional batch sync that inserts new jobs and deletes missing jobs, while removing Grafana Alloy from deploy.

**Architecture:** `src/database.ts` owns SQL persistence and will expose `syncJobs`, which deduplicates the current scrape result, inserts new rows in a transaction, and deletes stale rows for explicitly synced sources. `src/runner.ts` will call `syncJobs` instead of `saveNewJobs` and pass the sources fetched successfully by the full scrape. Deployment will run only API and Postgres.

**Tech Stack:** TypeScript, Node.js, pg, PostgreSQL, Docker Compose, GitHub Actions.

---

### Task 1: Batch Sync Jobs In Database

**Files:**
- Modify: `src/database.ts`

- [ ] **Step 1: Rename persistence export**

Replace `saveNewJobs` with `syncJobs(pool, jobs, syncedSources)` preserving the same return type, because callers still need only the newly found jobs for email notification.

- [ ] **Step 2: Implement transaction**

Use `BEGIN`, `COMMIT`, and `ROLLBACK` around the full sync.

- [ ] **Step 3: Deduplicate current jobs**

Use `new Map(jobs.map((job) => [job.id, job]))` and insert only unique jobs.

- [ ] **Step 4: Fetch existing IDs for current sources**

Query existing `id` values with `WHERE source = ANY($1::text[])` for the explicit `syncedSources` before inserting, so returned `newJobs` remains accurate.

- [ ] **Step 5: Insert current jobs in one SQL statement**

Use `unnest` arrays for all job columns and `ON CONFLICT (source, company, external_id) DO NOTHING`.

- [ ] **Step 6: Delete stale jobs for current sources**

Run `DELETE FROM jobs WHERE source = ANY($1::text[]) AND NOT (id = ANY($2::text[]))`.

- [ ] **Step 7: Preserve empty result behavior**

If the full scrape succeeds and a source returns zero jobs, its existing rows are deleted because `runner` still passes that source in `syncedSources`. If any source fails, `runner` will not call `syncJobs` because fetch errors abort the run.

### Task 2: Update Runner Dependency

**Files:**
- Modify: `src/runner.ts`

- [ ] **Step 1: Import `syncJobs` from database**

Replace the current `saveNewJobs as saveNewJobsToDatabase` import with `syncJobs as syncJobsToDatabase`.

- [ ] **Step 2: Update dependency interface**

Rename `saveNewJobs` to `syncJobs` and include a `syncedSources: JobSource[]` parameter.

- [ ] **Step 3: Update default dependency and run call**

Call `dependencies.syncJobs(pool, jobs, ["oracle", "gupy", "izirh", "mindsight"])` and keep the email behavior based on the returned new jobs.

### Task 3: Remove Alloy From Deployment

**Files:**
- Modify: `docker-compose.deploy.yml`
- Modify: `.github/workflows/deploy.yml`

- [ ] **Step 1: Remove Alloy service**

Delete the `alloy` service from `docker-compose.deploy.yml`.

- [ ] **Step 2: Remove Alloy config and volume**

Delete `configs.alloy_config` and `volumes.alloy_data` from `docker-compose.deploy.yml`.

- [ ] **Step 3: Keep API and Postgres on the same network**

Leave the `monitoring` network name unchanged to avoid unnecessary network churn.

- [ ] **Step 4: Pull only API in deploy**

Change `docker compose -f docker-compose.deploy.yml pull api alloy` to `docker compose -f docker-compose.deploy.yml pull api`.

### Task 4: Verify Without Automated Tests

**Files:**
- Read: `package.json`

- [ ] **Step 1: Typecheck/build**

Run: `pnpm build`
Expected: TypeScript compiles without errors.

- [ ] **Step 2: Validate Compose**

Run: `docker compose -f docker-compose.deploy.yml config`
Expected: Compose renders without the `alloy` service.

- [ ] **Step 3: Inspect diff**

Run: `git diff -- src/database.ts src/runner.ts docker-compose.deploy.yml .github/workflows/deploy.yml`
Expected: Diff only contains sync and Alloy removal changes.

---

## Self-Review

- Spec coverage: Covers batch insert, deletion of missing jobs, full failure protection via runner behavior, and Alloy removal.
- Placeholder scan: No TBD/TODO placeholders remain.
- Type consistency: `syncJobs(pool, jobs, syncedSources)` naming and signature are consistent across database and runner.

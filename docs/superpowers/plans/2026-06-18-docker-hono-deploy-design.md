# Docker Hono Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the scraper into a continuously running Hono API with scheduled daily runs, Docker/Postgres runtime, and GitHub Actions deployment to Docker Hub plus SSH server rollout.

**Architecture:** Split the current single `oracle.ts` into focused modules under `src/`: scraping, database access, run coordination, scheduling, HTTP app, and process startup. The server runs continuously with Hono, persists jobs in Postgres, and schedules scraper runs at `09:00`, `14:00`, and `19:00` in `America/Sao_Paulo`. Docker Compose runs API and Postgres locally and in deploy, while GitHub Actions builds the API image and the server only pulls the latest image.

**Tech Stack:** TypeScript, Node.js ESM, pnpm, Hono, `@hono/node-server`, `node-cron`, `pg`, Docker, Docker Compose, GitHub Actions, Docker Hub.

**Implementation note:** The user requested no tests during execution, so the implementation should verify with build, Docker image build, Compose config, and runtime health checks instead of adding test files.

---

## File Structure

- Modify: `package.json` to add API dependencies and test/build scripts.
- Create: `tsconfig.json` to centralize TypeScript build settings.
- Create: `src/config.ts` for environment parsing and defaults.
- Create: `src/oracle.ts` for Oracle fetch and job normalization logic.
- Create: `src/database.ts` for Postgres schema and query functions.
- Create: `src/runner.ts` for scrape execution, last-run state, and concurrency protection.
- Create: `src/scheduler.ts` for fixed-time scheduling at `09:00`, `14:00`, `19:00`.
- Create: `src/app.ts` for Hono routes.
- Create: `src/index.ts` for process startup.
- Modify: `oracle.ts` into a compatibility CLI wrapper that calls the new modules, or remove it from scripts after migration.
- Create: `tests/scheduler.test.ts` for scheduler constants and cron expressions.
- Create: `tests/runner.test.ts` for concurrency protection.
- Create: `.env` with safe local Docker defaults.
- Create: `.env.example` with example values.
- Create: `.dockerignore` to keep images small.
- Create: `Dockerfile` for production API image.
- Create: `docker-compose.yml` for local API + Postgres.
- Create: `docker-compose.deploy.yml` for server deploy API + Postgres.
- Create: `.github/workflows/deploy.yml` for build, push, and SSH deploy.

## Task 1: Add Dependencies and TypeScript Project Config

**Files:**
- Modify: `package.json`
- Create: `tsconfig.json`

- [ ] **Step 1: Update `package.json` scripts and dependencies**

Replace `package.json` with:

```json
{
  "name": "vagas",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx src/index.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/src/index.js",
    "test": "node --test dist/tests/*.test.js"
  },
  "dependencies": {
    "@hono/node-server": "latest",
    "dotenv": "latest",
    "hono": "latest",
    "node-cron": "latest",
    "pg": "latest"
  },
  "devDependencies": {
    "@types/node": "latest",
    "@types/pg": "latest",
    "tsx": "latest",
    "typescript": "latest"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

Create `tsconfig.json` with:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "types": ["node"],
    "strict": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "outDir": "dist",
    "rootDir": "."
  },
  "include": ["src/**/*.ts", "tests/**/*.ts"],
  "exclude": ["dist", "node_modules"]
}
```

- [ ] **Step 3: Install dependencies**

Run: `pnpm install`

Expected: `pnpm-lock.yaml` updates and install exits with code `0`.

- [ ] **Step 4: Verify build has expected initial failure**

Run: `pnpm build`

Expected: FAIL because `src/index.ts` does not exist yet.

## Task 2: Add Config Module

**Files:**
- Create: `src/config.ts`

- [ ] **Step 1: Create `src/config.ts`**

```ts
import "dotenv/config";

export interface AppConfig {
  port: number;
  databaseUrl: string;
  timezone: string;
  oracleDomain: string;
  oracleSiteNumber: string;
  oracleLocationId: string;
  oracleKeyword: string | null;
  oraclePageSize: number;
  oracleRequestDelay: number;
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;

  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be a valid number`);
  }

  return value;
}

export function loadConfig(): AppConfig {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  return {
    port: readNumber("PORT", 3000),
    databaseUrl,
    timezone: process.env.TZ || "America/Sao_Paulo",
    oracleDomain: process.env.ORACLE_DOMAIN || "eeho.fa.us2.oraclecloud.com",
    oracleSiteNumber: process.env.ORACLE_SITE_NUMBER || "CX_45001",
    oracleLocationId: process.env.ORACLE_LOCATION_ID || "300000000106728",
    oracleKeyword: process.env.ORACLE_KEYWORD || null,
    oraclePageSize: readNumber("ORACLE_PAGE_SIZE", 25),
    oracleRequestDelay: readNumber("ORACLE_REQUEST_DELAY", 600)
  };
}
```

- [ ] **Step 2: Run build to verify config compiles after later entrypoint is added**

Run: `pnpm build`

Expected: still FAIL because `src/index.ts` does not exist. No TypeScript errors should reference `src/config.ts`.

## Task 3: Move Oracle Scraper Into a Reusable Module

**Files:**
- Create: `src/oracle.ts`
- Modify: `oracle.ts`

- [ ] **Step 1: Create `src/oracle.ts`**

```ts
import { randomUUID } from "crypto";
import type { AppConfig } from "./config.js";

export interface OracleJob {
  Id: string;
  Title: string;
  PrimaryLocation: string;
  PrimaryLocationCountry: string;
  PostedDate: string;
  ShortDescriptionStr?: string;
  HotJobFlag?: boolean;
  TrendingFlag?: boolean;
  ExternalJobURL?: string;
}

interface OracleApiResponse {
  items: Array<{
    TotalJobsCount: number;
    requisitionList: OracleJob[];
  }>;
  hasMore: boolean;
}

export interface NormalizedJob {
  id: string;
  title: string;
  location: string | null;
  country: string | null;
  postedDate: string | null;
  description: string;
  hotJob: boolean;
  trending: boolean;
  jobUrl: string;
}

function buildHeaders() {
  return {
    "ora-irc-cx-userid": randomUUID(),
    "ora-irc-language": "en",
    "content-type": "application/vnd.oracle.adf.resourceitem+json;charset=utf-8",
    accept: "application/json"
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJobsPage(
  config: AppConfig,
  offset: number
): Promise<{ jobs: OracleJob[]; total: number; hasMore: boolean }> {
  const finderParts = [
    `siteNumber=${config.oracleSiteNumber}`,
    "facetsList=LOCATIONS;WORK_LOCATIONS;WORKPLACE_TYPES;TITLES;CATEGORIES;ORGANIZATIONS;POSTING_DATES;FLEX_FIELDS",
    `limit=${config.oraclePageSize}`,
    `offset=${offset}`,
    `locationId=${config.oracleLocationId}`,
    "sortBy=POSTING_DATES_DESC",
    config.oracleKeyword ? `keyword=${config.oracleKeyword}` : ""
  ]
    .filter(Boolean)
    .join(",");

  const params = new URLSearchParams({
    onlyData: "true",
    expand: [
      "requisitionList.workLocation",
      "requisitionList.otherWorkLocations",
      "requisitionList.secondaryLocations",
      "flexFieldsFacet.values",
      "requisitionList.requisitionFlexFields"
    ].join(","),
    finder: `findReqs;${finderParts}`
  });

  const url = `https://${config.oracleDomain}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?${params}`;
  const response = await fetch(url, { headers: buildHeaders() });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  const data = (await response.json()) as OracleApiResponse;
  const item = data.items?.[0];

  if (!item) return { jobs: [], total: 0, hasMore: false };

  return {
    jobs: item.requisitionList ?? [],
    total: item.TotalJobsCount ?? 0,
    hasMore: data.hasMore
  };
}

export async function fetchAllJobs(config: AppConfig): Promise<OracleJob[]> {
  const allJobs: OracleJob[] = [];
  let offset = 0;
  let total: number | null = null;

  while (true) {
    console.log(`Fetching Oracle jobs page offset=${offset}`);
    const page = await fetchJobsPage(config, offset);

    if (total === null) {
      total = page.total;
      console.log(`Oracle jobs total=${total}`);
    }

    allJobs.push(...page.jobs);
    console.log(`Oracle jobs page_count=${page.jobs.length} accumulated=${allJobs.length}`);

    if (!page.hasMore || page.jobs.length === 0) break;

    offset += config.oraclePageSize;
    await sleep(config.oracleRequestDelay);
  }

  return allJobs;
}

export function normalizeJob(job: OracleJob): NormalizedJob {
  return {
    id: job.Id,
    title: job.Title,
    location: job.PrimaryLocation ?? null,
    country: job.PrimaryLocationCountry ?? null,
    postedDate: job.PostedDate ?? null,
    description: job.ShortDescriptionStr ?? "",
    hotJob: job.HotJobFlag ?? false,
    trending: job.TrendingFlag ?? false,
    jobUrl: job.ExternalJobURL ?? `https://careers.oracle.com/en/sites/jobsearch/job/${job.Id}`
  };
}
```

- [ ] **Step 2: Replace root `oracle.ts` with a CLI wrapper**

```ts
import { Pool } from "pg";
import { loadConfig } from "./src/config.js";
import { fetchAllJobs, normalizeJob } from "./src/oracle.js";
import { ensureSchema, saveNewJobs } from "./src/database.js";

async function main() {
  const config = loadConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });

  try {
    await ensureSchema(pool);
    const jobs = await fetchAllJobs(config);
    const normalizedJobs = jobs.map(normalizeJob);
    const newJobs = await saveNewJobs(pool, normalizedJobs);
    console.log(`Saved ${newJobs.length} new job(s)`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("CLI run failed", error);
  process.exit(1);
});
```

- [ ] **Step 3: Run build to verify expected database module failure**

Run: `pnpm build`

Expected: FAIL because `src/database.ts` does not exist yet.

## Task 4: Add Database Module

**Files:**
- Create: `src/database.ts`

- [ ] **Step 1: Create `src/database.ts`**

```ts
import type { Pool } from "pg";
import type { NormalizedJob } from "./oracle.js";

export async function ensureSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS oracle_jobs (
      id            TEXT PRIMARY KEY,
      title         TEXT NOT NULL,
      location      TEXT,
      country       TEXT,
      posted_date   TEXT,
      description   TEXT,
      hot_job       BOOLEAN DEFAULT false,
      trending      BOOLEAN DEFAULT false,
      job_url       TEXT,
      found_at      TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

export async function listJobs(pool: Pool): Promise<NormalizedJob[]> {
  const result = await pool.query<{
    id: string;
    title: string;
    location: string | null;
    country: string | null;
    posted_date: string | null;
    description: string;
    hot_job: boolean;
    trending: boolean;
    job_url: string;
  }>(`
    SELECT id, title, location, country, posted_date, description, hot_job, trending, job_url
    FROM oracle_jobs
    ORDER BY found_at DESC
  `);

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    location: row.location,
    country: row.country,
    postedDate: row.posted_date,
    description: row.description,
    hotJob: row.hot_job,
    trending: row.trending,
    jobUrl: row.job_url
  }));
}

export async function saveNewJobs(pool: Pool, jobs: NormalizedJob[]): Promise<NormalizedJob[]> {
  const newJobs: NormalizedJob[] = [];

  for (const job of jobs) {
    const result = await pool.query(
      `INSERT INTO oracle_jobs
        (id, title, location, country, posted_date, description, hot_job, trending, job_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO NOTHING`,
      [
        job.id,
        job.title,
        job.location,
        job.country,
        job.postedDate,
        job.description,
        job.hotJob,
        job.trending,
        job.jobUrl
      ]
    );

    if (result.rowCount === 1) {
      newJobs.push(job);
    }
  }

  return newJobs;
}

export async function checkDatabase(pool: Pool): Promise<boolean> {
  await pool.query("SELECT 1");
  return true;
}
```

- [ ] **Step 2: Run build to verify expected entrypoint failure remains**

Run: `pnpm build`

Expected: FAIL because `src/index.ts` does not exist yet. No TypeScript errors should reference `src/database.ts`.

## Task 5: Add Runner With Concurrency Protection

**Files:**
- Create: `src/runner.ts`
- Create: `tests/runner.test.ts`

- [ ] **Step 1: Write runner test**

Create `tests/runner.test.ts` with:

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { createRunCoordinator } from "../src/runner.js";

test("run coordinator rejects concurrent runs", async () => {
  let releaseRun: (() => void) | null = null;
  const coordinator = createRunCoordinator(async () => {
    await new Promise<void>((resolve) => {
      releaseRun = resolve;
    });

    return { fetched: 1, saved: 1 };
  });

  const firstRun = coordinator.run("manual");
  const secondRun = await coordinator.run("manual");

  assert.equal(secondRun.status, "already_running");
  releaseRun?.();

  const firstResult = await firstRun;
  assert.equal(firstResult.status, "success");
  assert.equal(firstResult.fetched, 1);
  assert.equal(firstResult.saved, 1);
});
```

- [ ] **Step 2: Create `src/runner.ts`**

```ts
import type { Pool } from "pg";
import type { AppConfig } from "./config.js";
import { ensureSchema, saveNewJobs } from "./database.js";
import { fetchAllJobs, normalizeJob } from "./oracle.js";

export type RunSource = "scheduled" | "manual";

export interface LastRunState {
  status: "idle" | "running" | "success" | "error";
  source: RunSource | null;
  startedAt: string | null;
  finishedAt: string | null;
  fetched: number;
  saved: number;
  error: string | null;
}

export type RunResult =
  | { status: "already_running"; state: LastRunState }
  | { status: "success"; fetched: number; saved: number; state: LastRunState }
  | { status: "error"; error: string; state: LastRunState };

export function createInitialRunState(): LastRunState {
  return {
    status: "idle",
    source: null,
    startedAt: null,
    finishedAt: null,
    fetched: 0,
    saved: 0,
    error: null
  };
}

export function createRunCoordinator(
  execute: (source: RunSource) => Promise<{ fetched: number; saved: number }>
) {
  let running = false;
  let state = createInitialRunState();

  return {
    getState() {
      return state;
    },

    async run(source: RunSource): Promise<RunResult> {
      if (running) {
        return { status: "already_running", state };
      }

      running = true;
      state = {
        status: "running",
        source,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        fetched: 0,
        saved: 0,
        error: null
      };

      try {
        const result = await execute(source);
        state = {
          ...state,
          status: "success",
          finishedAt: new Date().toISOString(),
          fetched: result.fetched,
          saved: result.saved,
          error: null
        };

        return { status: "success", fetched: result.fetched, saved: result.saved, state };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        state = {
          ...state,
          status: "error",
          finishedAt: new Date().toISOString(),
          error: message
        };

        return { status: "error", error: message, state };
      } finally {
        running = false;
      }
    }
  };
}

export function createScrapeRunner(config: AppConfig, pool: Pool) {
  return createRunCoordinator(async (source) => {
    console.log(`Scrape run started source=${source}`);
    await ensureSchema(pool);

    const oracleJobs = await fetchAllJobs(config);
    const jobs = oracleJobs.map(normalizeJob);
    const newJobs = await saveNewJobs(pool, jobs);

    console.log(`Scrape run finished source=${source} fetched=${jobs.length} saved=${newJobs.length}`);
    return { fetched: jobs.length, saved: newJobs.length };
  });
}
```

- [ ] **Step 3: Run test to verify it compiles after entrypoint task**

Run: `pnpm build && pnpm test`

Expected now: FAIL until `src/index.ts`, `src/app.ts`, and `src/scheduler.ts` are added in later tasks.

## Task 6: Add Scheduler

**Files:**
- Create: `src/scheduler.ts`
- Create: `tests/scheduler.test.ts`

- [ ] **Step 1: Write scheduler test**

Create `tests/scheduler.test.ts` with:

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { SCHEDULED_HOURS, buildCronExpression } from "../src/scheduler.js";

test("scheduler uses the approved daily hours", () => {
  assert.deepEqual(SCHEDULED_HOURS, [9, 14, 19]);
});

test("scheduler builds one cron expression per approved hour", () => {
  assert.deepEqual(buildCronExpression(), ["0 9 * * *", "0 14 * * *", "0 19 * * *"]);
});
```

- [ ] **Step 2: Create `src/scheduler.ts`**

```ts
import cron from "node-cron";
import type { RunSource } from "./runner.js";

export const SCHEDULED_HOURS = [9, 14, 19] as const;

export function buildCronExpression(): string[] {
  return SCHEDULED_HOURS.map((hour) => `0 ${hour} * * *`);
}

export function startScheduler(options: {
  timezone: string;
  run: (source: RunSource) => Promise<unknown>;
}) {
  const tasks = buildCronExpression().map((expression) =>
    cron.schedule(
      expression,
      () => {
        void options.run("scheduled");
      },
      { timezone: options.timezone }
    )
  );

  console.log(`Scheduler started timezone=${options.timezone} hours=${SCHEDULED_HOURS.join(",")}`);

  return {
    stop() {
      for (const task of tasks) {
        task.stop();
      }
    }
  };
}
```

- [ ] **Step 3: Run build and test**

Run: `pnpm build && pnpm test`

Expected now: FAIL until API and entrypoint are added.

## Task 7: Add Hono API and Entrypoint

**Files:**
- Create: `src/app.ts`
- Create: `src/index.ts`

- [ ] **Step 1: Create `src/app.ts`**

```ts
import { Hono } from "hono";
import type { Pool } from "pg";
import { checkDatabase, ensureSchema, listJobs } from "./database.js";
import type { createScrapeRunner } from "./runner.js";

type Runner = ReturnType<typeof createScrapeRunner>;

export function createApp(pool: Pool, runner: Runner) {
  const app = new Hono();

  app.get("/health", async (context) => {
    let database = "up";

    try {
      await checkDatabase(pool);
    } catch {
      database = "down";
    }

    return context.json({
      status: database === "up" ? "ok" : "degraded",
      database,
      lastRun: runner.getState()
    });
  });

  app.get("/jobs", async (context) => {
    await ensureSchema(pool);
    const jobs = await listJobs(pool);
    return context.json({ jobs });
  });

  app.post("/run", async (context) => {
    const result = await runner.run("manual");

    if (result.status === "already_running") {
      return context.json(result, 409);
    }

    if (result.status === "error") {
      return context.json(result, 500);
    }

    return context.json(result);
  });

  return app;
}
```

- [ ] **Step 2: Create `src/index.ts`**

```ts
import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { ensureSchema } from "./database.js";
import { createScrapeRunner } from "./runner.js";
import { startScheduler } from "./scheduler.js";

async function main() {
  const config = loadConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });

  await ensureSchema(pool);

  const runner = createScrapeRunner(config, pool);
  const app = createApp(pool, runner);
  const scheduler = startScheduler({ timezone: config.timezone, run: runner.run });

  const server = serve({ fetch: app.fetch, port: config.port }, () => {
    console.log(`API listening on port ${config.port}`);
  });

  async function shutdown(signal: string) {
    console.log(`Received ${signal}, shutting down`);
    scheduler.stop();
    server.close();
    await pool.end();
    process.exit(0);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("API startup failed", error);
  process.exit(1);
});
```

- [ ] **Step 3: Build and run tests**

Run: `pnpm build && pnpm test`

Expected: PASS. The test output shows two scheduler tests and one runner test passing.

## Task 8: Add Environment Files

**Files:**
- Create: `.env`
- Create: `.env.example`

- [ ] **Step 1: Create `.env` with local defaults**

```dotenv
PORT=3000
TZ=America/Sao_Paulo

POSTGRES_DB=vagas
POSTGRES_USER=vagas
POSTGRES_PASSWORD=vagas
DATABASE_URL=postgres://vagas:vagas@postgres:5432/vagas

ORACLE_DOMAIN=eeho.fa.us2.oraclecloud.com
ORACLE_SITE_NUMBER=CX_45001
ORACLE_LOCATION_ID=300000000106728
ORACLE_PAGE_SIZE=25
ORACLE_REQUEST_DELAY=600
```

- [ ] **Step 2: Create `.env.example`**

```dotenv
PORT=3000
TZ=America/Sao_Paulo

POSTGRES_DB=vagas
POSTGRES_USER=vagas
POSTGRES_PASSWORD=change-this-password
DATABASE_URL=postgres://vagas:change-this-password@postgres:5432/vagas

ORACLE_DOMAIN=eeho.fa.us2.oraclecloud.com
ORACLE_SITE_NUMBER=CX_45001
ORACLE_LOCATION_ID=300000000106728
ORACLE_PAGE_SIZE=25
ORACLE_REQUEST_DELAY=600
```

- [ ] **Step 3: Verify config loads with local env**

Run: `pnpm build`

Expected: PASS.

## Task 9: Add Docker Runtime

**Files:**
- Create: `.dockerignore`
- Create: `Dockerfile`
- Create: `docker-compose.yml`
- Create: `docker-compose.deploy.yml`

- [ ] **Step 1: Create `.dockerignore`**

```dockerignore
node_modules
dist
.git
.github
docs
*.log
```

- [ ] **Step 2: Create `Dockerfile`**

```dockerfile
FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY --from=deps /app/node_modules ./node_modules
COPY package.json pnpm-lock.yaml tsconfig.json ./
COPY src ./src
COPY tests ./tests
RUN pnpm build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["node", "dist/src/index.js"]
```

- [ ] **Step 3: Create `docker-compose.yml`**

```yaml
services:
  api:
    build: .
    env_file:
      - .env
    ports:
      - "3000:3000"
    depends_on:
      postgres:
        condition: service_healthy

  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: ${POSTGRES_DB}
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  postgres_data:
```

- [ ] **Step 4: Create `docker-compose.deploy.yml`**

```yaml
services:
  api:
    image: caiobalieiro/vagas-api:latest
    restart: unless-stopped
    env_file:
      - .env
    ports:
      - "3000:3000"
    depends_on:
      postgres:
        condition: service_healthy

  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${POSTGRES_DB}
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  postgres_data:
```

- [ ] **Step 5: Verify Docker image builds**

Run: `docker build -t caiobalieiro/vagas-api:test .`

Expected: PASS and image is created locally.

- [ ] **Step 6: Verify Compose config renders**

Run: `docker compose --env-file .env config`

Expected: PASS and rendered services include `api` and `postgres`.

## Task 10: Add GitHub Actions Deploy Workflow

**Files:**
- Create: `.github/workflows/deploy.yml`

- [ ] **Step 1: Create workflow directory if missing**

Run: `mkdir -p .github/workflows`

Expected: directory exists.

- [ ] **Step 2: Create `.github/workflows/deploy.yml`**

```yaml
name: Deploy

on:
  push:
    branches:
      - main

env:
  IMAGE_NAME: caiobalieiro/vagas-api
  DEPLOY_DIR: /home/ubuntu/.app

jobs:
  deploy:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Log in to Docker Hub
        uses: docker/login-action@v3
        with:
          username: ${{ secrets.DOCKERHUB_USERNAME }}
          password: ${{ secrets.DOCKERHUB_TOKEN }}

      - name: Build and push image
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: |
            ${{ env.IMAGE_NAME }}:latest
            ${{ env.IMAGE_NAME }}:${{ github.sha }}

      - name: Upload deploy compose file
        uses: appleboy/scp-action@v0.1.7
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          key: ${{ secrets.SSH_PRIVATE_KEY }}
          port: ${{ secrets.SSH_PORT || 22 }}
          source: "docker-compose.deploy.yml,.env.example"
          target: ${{ env.DEPLOY_DIR }}

      - name: Deploy over SSH
        uses: appleboy/ssh-action@v1.2.0
        with:
          host: ${{ secrets.SSH_HOST }}
          username: ${{ secrets.SSH_USER }}
          key: ${{ secrets.SSH_PRIVATE_KEY }}
          port: ${{ secrets.SSH_PORT || 22 }}
          script: |
            set -e
            mkdir -p "${{ env.DEPLOY_DIR }}"
            cd "${{ env.DEPLOY_DIR }}"
            if [ ! -f .env ]; then
              cp .env.example .env
            fi
            docker compose -f docker-compose.deploy.yml pull api
            docker image prune -af
            docker compose -f docker-compose.deploy.yml up -d
```

- [ ] **Step 3: Verify workflow YAML is present**

Run: `pnpm build && pnpm test`

Expected: PASS. Workflow syntax will be validated by GitHub on push.

## Task 11: Full Local Verification

**Files:**
- No new files.

- [ ] **Step 1: Run TypeScript build and tests**

Run: `pnpm build && pnpm test`

Expected: PASS.

- [ ] **Step 2: Build Docker image**

Run: `docker build -t caiobalieiro/vagas-api:test .`

Expected: PASS.

- [ ] **Step 3: Start local Compose stack**

Run: `docker compose --env-file .env up -d --build`

Expected: PASS. Containers `vagas-api-1` and `vagas-postgres-1` or equivalent names are running.

- [ ] **Step 4: Check API health**

Run: `curl -f http://localhost:3000/health`

Expected: JSON response with `"status":"ok"` or `"status":"degraded"`. `"database":"up"` is required for success.

- [ ] **Step 5: Check jobs endpoint**

Run: `curl -f http://localhost:3000/jobs`

Expected: JSON response with a `jobs` array.

- [ ] **Step 6: Stop local Compose stack**

Run: `docker compose --env-file .env down`

Expected: PASS. Containers stop; volume remains for local data persistence.

## Task 12: Final Review

**Files:**
- Inspect all changed files.

- [ ] **Step 1: Review generated files for secrets**

Run: `grep -R "DOCKERHUB_TOKEN\|SSH_PRIVATE_KEY\|BEGIN OPENSSH\|BEGIN RSA" . --exclude-dir=node_modules --exclude-dir=.git`

Expected: no matches containing actual secret values. References to GitHub secret names in `.github/workflows/deploy.yml` are acceptable.

- [ ] **Step 2: Review deploy requirement coverage**

Confirm these exact conditions are true:

```text
docker-compose.deploy.yml uses image caiobalieiro/vagas-api:latest for api.
docker-compose.deploy.yml includes postgres with a persistent volume.
.github/workflows/deploy.yml runs only on push to main.
.github/workflows/deploy.yml pushes latest and commit SHA tags to Docker Hub.
.github/workflows/deploy.yml runs docker compose pull api on the server.
.github/workflows/deploy.yml runs docker image prune -af on the server.
.github/workflows/deploy.yml runs docker compose -f docker-compose.deploy.yml up -d on the server.
src/scheduler.ts schedules only 09:00, 14:00, and 19:00.
src/scheduler.ts uses America/Sao_Paulo through config default TZ.
```

- [ ] **Step 3: Commit if this workspace becomes a Git repository**

Run: `git status --short`

Expected in current workspace: may FAIL with `not a git repository`. If it is a Git repository later, stage only intended files and commit:

```bash
git add package.json pnpm-lock.yaml tsconfig.json src tests .env .env.example .dockerignore Dockerfile docker-compose.yml docker-compose.deploy.yml .github/workflows/deploy.yml docs/superpowers/specs/2026-06-18-docker-hono-deploy-design.md docs/superpowers/plans/2026-06-18-docker-hono-deploy-design.md
git commit -m "feat: add dockerized hono deploy"
```

---

## Self-Review

- Spec coverage: API Hono, fixed scheduler, `.env`, Docker, Docker Compose deploy, Docker Hub image, SSH pull-only deploy, image cleanup, and verification are covered by Tasks 1 through 12.
- Placeholder scan: no incomplete markers are present. Environment examples use concrete local values.
- Type consistency: `NormalizedJob`, `RunResult`, `LastRunState`, `createScrapeRunner`, `startScheduler`, and `createApp` names are consistent across tasks.

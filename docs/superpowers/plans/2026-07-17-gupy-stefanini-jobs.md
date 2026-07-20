# Gupy Stefanini Jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Stefanini/Gupy job fetching while moving persistence and notifications to a shared multi-source job model.

**Architecture:** Create a shared `NormalizedJob` model, replace Oracle-specific persistence with a generic `jobs` table, add a Gupy scraper for Stefanini, and update the runner to fetch Oracle plus Gupy before saving and emailing. Keep API shape simple by returning all jobs from the generic table.

**Tech Stack:** TypeScript, Node 22+ `fetch`, Hono, Postgres via `pg`, Resend, `node:test` with `tsx --test`.

---

## File Structure

- Create `src/jobs.ts`: shared `NormalizedJob`, source/company types, and stable ID helper.
- Create `src/gupy.ts`: Stefanini/Gupy API types, page fetching, pagination, and normalization.
- Modify `src/oracle.ts`: import shared job type and add `source`, `company`, `externalId`, and stable `id` during normalization.
- Modify `src/database.ts`: create/list/insert generic `jobs` rows instead of `oracle_jobs`.
- Modify `src/email.ts`: import shared job type and format grouped email subjects.
- Modify `src/runner.ts`: fetch Oracle and Gupy jobs in one run, save all, email once.
- Modify `src/config.ts` and `.env.example`: add Gupy page size and request delay.
- Modify `tsconfig.json`: include tests in type checking.
- Add `tests/*.test.ts`: cover database SQL behavior, email subject grouping, and Gupy normalization.

### Task 1: Shared Job Model and Email Grouping

**Files:**
- Create: `src/jobs.ts`
- Modify: `src/email.ts`
- Create: `tests/email.test.ts`

- [ ] **Step 1: Write failing email grouping test**

```ts
import test from "node:test";
import assert from "node:assert/strict";
import { buildNewJobsEmailSubject } from "../src/email.js";
import type { NormalizedJob } from "../src/jobs.js";

function job(company: string): NormalizedJob {
  return {
    id: `gupy:${company}:1`,
    source: "gupy",
    company,
    externalId: "1",
    title: "Developer",
    location: "Remote",
    country: "BR",
    postedDate: "2026-07-17",
    description: "Job",
    hotJob: false,
    trending: false,
    jobUrl: "https://example.com/job/1",
  };
}

test("builds grouped new jobs email subject by company", () => {
  const subject = buildNewJobsEmailSubject([
    { ...job("oracle"), source: "oracle", id: "oracle:oracle:1" },
    { ...job("oracle"), source: "oracle", id: "oracle:oracle:2", externalId: "2" },
    job("stefanini"),
  ]);

  assert.equal(subject, "Novas vagas encontradas: 2 oracle, 1 stefanini");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec tsx --test tests/email.test.ts`

Expected: FAIL because `src/jobs.ts` or `buildNewJobsEmailSubject` does not exist.

- [ ] **Step 3: Implement shared model and subject formatter**

Add `src/jobs.ts` and export `buildJobId`. Update `src/email.ts` to import `NormalizedJob` from `./jobs.js` and export `buildNewJobsEmailSubject`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec tsx --test tests/email.test.ts`

Expected: PASS.

### Task 2: Generic Database Persistence

**Files:**
- Modify: `src/database.ts`
- Create: `tests/database.test.ts`

- [ ] **Step 1: Write failing database tests with a fake pool**

Test that `ensureSchema` creates `jobs`, `saveNewJobs` inserts `source`, `company`, and `external_id`, skips conflicts, and `listJobs` maps snake_case rows back to `NormalizedJob`.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec tsx --test tests/database.test.ts`

Expected: FAIL because SQL still references `oracle_jobs`.

- [ ] **Step 3: Implement generic SQL**

Update `ensureSchema`, `listJobs`, and `saveNewJobs` to use `jobs` and `ON CONFLICT (source, company, external_id) DO NOTHING`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec tsx --test tests/database.test.ts`

Expected: PASS.

### Task 3: Oracle Shared Normalization

**Files:**
- Modify: `src/oracle.ts`
- Create: `tests/oracle.test.ts`

- [ ] **Step 1: Write failing Oracle normalization test**

Test that `normalizeJob` returns `source: "oracle"`, `company: "oracle"`, `externalId`, and a stable `id` while preserving existing title/location/url fields.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec tsx --test tests/oracle.test.ts`

Expected: FAIL because Oracle normalized jobs do not include source/company metadata.

- [ ] **Step 3: Update Oracle normalization**

Import `NormalizedJob` and `buildJobId` from `src/jobs.ts`, remove the local `NormalizedJob` interface, and include shared metadata.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec tsx --test tests/oracle.test.ts`

Expected: PASS.

### Task 4: Gupy Stefanini Scraper

**Files:**
- Create: `src/gupy.ts`
- Modify: `src/config.ts`
- Modify: `.env.example`
- Create: `tests/gupy.test.ts`

- [ ] **Step 1: Write failing Gupy normalization test**

Test that a Stefanini/Gupy job normalizes to `source: "gupy"`, `company: "stefanini"`, stable ID, title, location, posted date, description, and job URL.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec tsx --test tests/gupy.test.ts`

Expected: FAIL because `src/gupy.ts` does not exist.

- [ ] **Step 3: Implement Gupy module and config**

Create `src/gupy.ts` with hardcoded Stefanini company slug and page loop. Add `gupyPageSize` and `gupyRequestDelay` to config with env defaults.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec tsx --test tests/gupy.test.ts`

Expected: PASS.

### Task 5: Runner Integration

**Files:**
- Modify: `src/runner.ts`
- Create: `tests/runner.test.ts`

- [ ] **Step 1: Write failing runner integration test**

Test the lower-level implementation by exporting `runScrape(config, pool)`, injecting fake fetchers if needed, and asserting that Oracle plus Gupy jobs are saved together and emailed once.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec tsx --test tests/runner.test.ts`

Expected: FAIL because runner only fetches Oracle.

- [ ] **Step 3: Update runner**

Fetch Oracle and Gupy jobs, concatenate normalized jobs, call `saveNewJobs` once, and call `sendNewJobsEmail` once with combined new jobs.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec tsx --test tests/runner.test.ts`

Expected: PASS.

### Task 6: Build Verification

**Files:**
- Modify: `tsconfig.json`
- Modify: `package.json`

- [ ] **Step 1: Add test script and include tests in TypeScript project**

Add `"test": "tsx --test tests/**/*.test.ts"` and include `tests/**/*.ts` in `tsconfig.json`.

- [ ] **Step 2: Run all tests**

Run: `pnpm test`

Expected: PASS.

- [ ] **Step 3: Run build**

Run: `pnpm build`

Expected: PASS.

## Self-Review

- Spec coverage: generic database, Gupy Stefanini scraper, shared runner, single grouped email, and API list behavior are covered.
- Placeholder scan: no implementation placeholders remain in the plan; task steps identify exact files and commands.
- Type consistency: shared `NormalizedJob` metadata is used consistently by Oracle, Gupy, database, email, and runner.

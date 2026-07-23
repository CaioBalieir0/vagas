# Liebherr Guaratingueta Jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Liebherr job scraping while storing only jobs whose city is Guaratingueta.

**Architecture:** Add a focused `src/liebherr.ts` scraper that fetches Liebherr's list API page-by-page, filters by city locally, and normalizes jobs into the shared `NormalizedJob` shape. Wire the new source into `src/runner.ts` and add `liebherr` to `JobSource` so database sync can insert new jobs and delete stale Liebherr jobs.

**Tech Stack:** TypeScript, Node.js built-in `fetch`, existing PostgreSQL sync flow, existing logger.

---

## File Structure

- Create `src/liebherr.ts`: Liebherr API response types, pagination, city filtering, normalization.
- Modify `src/jobs.ts`: add `liebherr` to the `JobSource` union.
- Modify `src/runner.ts`: import Liebherr functions, add dependency hook, fetch jobs, include them in aggregate and synced sources.

Automated tests are intentionally omitted because `AGENTS.md` says not to add or run automated tests unless explicitly requested. Verification is `pnpm build` only.

### Task 1: Add Liebherr Source Type

**Files:**
- Modify: `src/jobs.ts`

- [ ] **Step 1: Add `liebherr` to `JobSource`**

Change line 1 to:

```ts
export type JobSource = "oracle" | "gupy" | "izirh" | "mindsight" | "liebherr";
```

### Task 2: Create Liebherr Scraper

**Files:**
- Create: `src/liebherr.ts`

- [ ] **Step 1: Add constants, types, and helpers**

Create `src/liebherr.ts` with:

```ts
import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

const LIEBHERR_COMPANY = "Liebherr";
const LIEBHERR_CITY_LABEL = "Guaratinguetá";
const LIEBHERR_PAGE_SIZE = 10;
const LIEBHERR_BASE_URL = "https://www.liebherr.com";
const LIEBHERR_DETAIL_PAGE_ID = "6613085";

export interface LiebherrJob {
  city?: { label?: string | null } | null;
  company?: { name?: string | null } | null;
  jobId: string;
  jobDetailPageUrl?: string | null;
  title?: string | null;
  workArea?: { label?: string | null } | null;
}

interface LiebherrApiResponse {
  jobs?: LiebherrJob[];
  total?: number;
}

function buildJobsUrl(offset: number): string {
  const params = new URLSearchParams({
    detailPageId: LIEBHERR_DETAIL_PAGE_ID,
    filter: "",
    term: "",
    jobcountry: "",
  });

  return `${LIEBHERR_BASE_URL}/_api/app/job/list_page/pt-br/${offset}/${LIEBHERR_PAGE_SIZE}?${params}`;
}

function isWantedJob(job: LiebherrJob): boolean {
  return job.city?.label === LIEBHERR_CITY_LABEL;
}
```

- [ ] **Step 2: Add paginated fetch**

Append to `src/liebherr.ts`:

```ts
async function fetchJobsPage(offset: number): Promise<{ jobs: LiebherrJob[]; total: number | null }> {
  const url = buildJobsUrl(offset);
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "accept-language": "pt-BR,pt;q=0.9",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  const data = (await response.json()) as LiebherrApiResponse;
  return {
    jobs: data.jobs ?? [],
    total: data.total ?? null,
  };
}

export async function fetchAllJobs(_config: AppConfig): Promise<LiebherrJob[]> {
  const allJobs: LiebherrJob[] = [];
  let offset = 0;
  let total: number | null = null;

  while (true) {
    log("info", "liebherr_jobs_page_fetching", "Fetching Liebherr jobs page", {
      offset,
    });

    const page = await fetchJobsPage(offset);

    if (total === null) {
      total = page.total;
      log("info", "liebherr_jobs_total_found", "Liebherr jobs total found", {
        total: total ?? "unknown",
      });
    }

    allJobs.push(...page.jobs);
    log("info", "liebherr_jobs_page_fetched", "Fetched Liebherr jobs page", {
      pageCount: page.jobs.length,
      accumulated: allJobs.length,
    });

    if (page.jobs.length === 0) break;
    if (total !== null && allJobs.length >= total) break;

    offset += LIEBHERR_PAGE_SIZE;
  }

  return allJobs.filter(isWantedJob);
}
```

- [ ] **Step 3: Add normalization**

Append to `src/liebherr.ts`:

```ts
export function normalizeJob(job: LiebherrJob): NormalizedJob {
  const externalId = job.jobId;
  const companyName = job.company?.name ?? LIEBHERR_COMPANY;
  const description = [
    companyName ? `Empresa: ${companyName}` : null,
    job.workArea?.label ? `Área: ${job.workArea.label}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    id: buildJobId("liebherr", LIEBHERR_COMPANY, externalId),
    source: "liebherr",
    company: LIEBHERR_COMPANY,
    externalId,
    title: job.title ?? "Untitled",
    location: job.city?.label ?? null,
    country: "BR",
    postedDate: null,
    description,
    hotJob: false,
    trending: false,
    jobUrl: job.jobDetailPageUrl
      ? new URL(job.jobDetailPageUrl, LIEBHERR_BASE_URL).toString()
      : `${LIEBHERR_BASE_URL}/pt-br/j/carreira/ofertas-de-emprego/${externalId}-de-${LIEBHERR_DETAIL_PAGE_ID}`,
  };
}
```

### Task 3: Wire Liebherr Into Runner

**Files:**
- Modify: `src/runner.ts`

- [ ] **Step 1: Import Liebherr functions**

Add after the Tekno import block:

```ts
import {
  fetchAllJobs as fetchAllLiebherrJobs,
  normalizeJob as normalizeLiebherrJob,
} from "./liebherr.js";
```

- [ ] **Step 2: Add dependency shape and default dependency**

Add to `ScrapeDependencies` after `fetchTeknoJobs`:

```ts
  fetchLiebherrJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
```

Add to `defaultScrapeDependencies` after `fetchTeknoJobs`:

```ts
  fetchLiebherrJobs: async (config) => {
    const liebherrJobs = await fetchAllLiebherrJobs(config);
    return liebherrJobs.map(normalizeLiebherrJob);
  },
```

- [ ] **Step 3: Include Liebherr in scrape aggregation and sync**

In `runScrape`, fetch Liebherr after Tekno:

```ts
  const liebherrJobs = await dependencies.fetchLiebherrJobs(config);
```

Change the aggregate jobs line to:

```ts
  const jobs = [...oracleJobs, ...gupyJobs, ...embraerJobs, ...teknoJobs, ...liebherrJobs];
```

Add `"liebherr"` to `syncedSources`:

```ts
  const newJobs = await dependencies.syncJobs(pool, jobs, [
    "oracle",
    "gupy",
    "izirh",
    "mindsight",
    "liebherr",
  ]);
```

### Task 4: Verify Build

**Files:**
- No file changes.

- [ ] **Step 1: Run TypeScript build**

Run:

```bash
pnpm build
```

Expected: command exits with status 0 and emits no TypeScript errors.

### Self-Review

- Spec coverage: The plan creates a Liebherr scraper, filters only Guaratingueta jobs, normalizes jobs, and integrates sync deletion for stale Liebherr jobs.
- Placeholder scan: No TBD/TODO placeholders remain.
- Type consistency: `JobSource`, `buildJobId`, `NormalizedJob`, and runner dependency names match existing project patterns.

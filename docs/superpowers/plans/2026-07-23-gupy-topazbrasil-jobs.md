# Gupy Topaz Brasil Jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Topaz Brasil's Gupy page to the existing Gupy scraper and keep only remote or São Paulo non-hybrid jobs from Topaz.

**Architecture:** Reuse the existing `src/gupy.ts` strategy that fetches Gupy public pages from `__NEXT_DATA__`. Replace the single hardcoded company slug with a small company list, fetch each company page, and normalize jobs with the correct company slug so IDs and links remain company-specific.

**Tech Stack:** TypeScript, Node `fetch`, existing shared `NormalizedJob` model, existing `pnpm build` verification.

---

## File Structure

- Modify `src/gupy.ts`: add company metadata, fetch both `stefanini` and `topazbrasil`, apply Topaz-only filtering, normalize each Gupy job with its originating company slug.
- Do not modify database files: the shared `jobs` table already stores `source`, `company`, and company-scoped IDs.
- Do not add automated tests: repository instructions forbid adding or running automated tests unless explicitly requested.

### Task 1: Multi-Company Gupy Fetching

**Files:**
- Modify: `src/gupy.ts`

- [ ] **Step 1: Add company-aware types and constants**

In `src/gupy.ts`, replace `const STEFANINI_COMPANY = "stefanini";` with:

```ts
type GupyCompany = "stefanini" | "topazbrasil";

interface GupyCompanyConfig {
  slug: GupyCompany;
}

interface GupyCompanyJob {
  company: GupyCompany;
  job: GupyJob;
}

const GUPY_COMPANIES: GupyCompanyConfig[] = [
  { slug: "stefanini" },
  { slug: "topazbrasil" },
];
```

- [ ] **Step 2: Make page fetching company-aware**

Replace `fetchJobsPage()` with:

```ts
async function fetchJobsPage(company: GupyCompany): Promise<GupyJob[]> {
  const url = `https://${company}.gupy.io/`;
  const response = await fetch(url, { headers: { accept: "application/json" } });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  return extractJobsFromHtml(await response.text());
}
```

- [ ] **Step 3: Fetch all configured companies**

Change `fetchAllJobs` to return `Promise<GupyCompanyJob[]>`, loop over `GUPY_COMPANIES`, log each company, and return `jobs.map((job) => ({ company: company.slug, job }))`.

```ts
export async function fetchAllJobs(
  _config: AppConfig,
): Promise<GupyCompanyJob[]> {
  const allJobs: GupyCompanyJob[] = [];

  for (const company of GUPY_COMPANIES) {
    log("info", "gupy_jobs_fetching", "Fetching Gupy jobs", {
      company: company.slug,
    });

    const jobs = await fetchJobsPage(company.slug);

    log("info", "gupy_jobs_fetched", "Fetched Gupy jobs", {
      company: company.slug,
      total: jobs.length,
    });

    allJobs.push(...jobs.map((job) => ({ company: company.slug, job })));
  }

  return allJobs;
}
```

### Task 2: Topaz Location Filtering and Normalization

**Files:**
- Modify: `src/gupy.ts`

- [ ] **Step 1: Add helpers for Topaz filtering**

Add these helpers below `buildLocation`:

```ts
function normalizeText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function isRemoteJob(job: GupyJob): boolean {
  const workplaceType = normalizeText(job.workplace?.workplaceType);
  const location = normalizeText(buildLocation(job));
  const title = normalizeText(job.name ?? job.title);

  return (
    workplaceType.includes("remote") ||
    workplaceType.includes("remoto") ||
    location.includes("remote") ||
    location.includes("remoto") ||
    title.includes("remote") ||
    title.includes("remoto")
  );
}

function isHybridJob(job: GupyJob): boolean {
  const workplaceType = normalizeText(job.workplace?.workplaceType);
  const location = normalizeText(buildLocation(job));
  const title = normalizeText(job.name ?? job.title);

  return (
    workplaceType.includes("hybrid") ||
    workplaceType.includes("hibrido") ||
    location.includes("hybrid") ||
    location.includes("hibrido") ||
    title.includes("hybrid") ||
    title.includes("hibrido")
  );
}

function isSaoPauloJob(job: GupyJob): boolean {
  const city = normalizeText(job.city ?? job.workplace?.address?.city);
  const location = normalizeText(buildLocation(job));

  return city === "sao paulo" || location.includes("sao paulo");
}

function shouldIncludeCompanyJob(company: GupyCompany, job: GupyJob): boolean {
  if (company !== "topazbrasil") {
    return true;
  }

  if (isHybridJob(job)) {
    return false;
  }

  return isRemoteJob(job) || isSaoPauloJob(job);
}
```

- [ ] **Step 2: Apply filter during fetch**

In `fetchAllJobs`, replace the `allJobs.push` line with:

```ts
allJobs.push(
  ...jobs
    .filter((job) => shouldIncludeCompanyJob(company.slug, job))
    .map((job) => ({ company: company.slug, job })),
);
```

- [ ] **Step 3: Make normalization company-aware**

Replace `normalizeJob(job: GupyJob)` with:

```ts
export function normalizeJob(companyJob: GupyCompanyJob): NormalizedJob {
  const { company, job } = companyJob;
  const externalId = String(job.id);

  return {
    id: buildJobId("gupy", company, externalId),
    source: "gupy",
    company,
    externalId,
    title: job.name ?? job.title ?? "Untitled",
    location: buildLocation(job),
    country: job.country ?? job.workplace?.address?.country ?? null,
    postedDate: job.publishedDate ?? job.publicationDate ?? null,
    description: job.description ?? "",
    hotJob: false,
    trending: false,
    jobUrl:
      job.jobUrl ??
      `https://${company}.gupy.io/jobs/${externalId}?jobBoardSource=gupy_public_page`,
  };
}
```

### Task 3: Build Verification

**Files:**
- No source changes expected.

- [ ] **Step 1: Run TypeScript build**

Run:

```bash
pnpm build
```

Expected: command exits with status 0 and TypeScript emits no errors.

- [ ] **Step 2: Inspect working tree**

Run:

```bash
git status --short
```

Expected: source changes are limited to `src/gupy.ts` plus this plan file. Pre-existing unrelated modifications in `docker-compose.yml`, `observability/grafana/provisioning/dashboards/oracle-scraper.json`, and `observability/prometheus/prometheus.yml` must not be reverted or modified.

## Self-Review

- Spec coverage: Topaz Brasil is added to the existing Gupy scraper, follows the same page strategy as Stefanini, and applies the requested São Paulo/remote but not hybrid rule.
- Placeholder scan: no TBD/TODO placeholders remain.
- Type consistency: `fetchAllJobs` now returns `GupyCompanyJob[]`, and `normalizeJob` consumes the same shape.

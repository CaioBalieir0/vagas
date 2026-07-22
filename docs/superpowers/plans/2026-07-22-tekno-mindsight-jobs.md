# Tekno Mindsight Jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Tekno job postings from Mindsight to the existing scraper and notification flow.

**Architecture:** Create a focused `src/tekno.ts` scraper for the fixed Mindsight URL. Normalize Tekno postings into the shared `NormalizedJob` model with `source: "mindsight"` and `company: "Tekno"`, then include those jobs in `src/runner.ts` alongside existing sources.

**Tech Stack:** TypeScript, Node fetch, existing `NormalizedJob`, existing runner/database/email flow.

---

### Task 1: Add Tekno Mindsight Source

**Files:**
- Modify: `src/jobs.ts`
- Create: `src/tekno.ts`
- Modify: `src/runner.ts`

- [ ] **Step 1: Extend the job source type**

Update `src/jobs.ts` so `JobSource` includes Mindsight:

```ts
export type JobSource = "oracle" | "gupy" | "izirh" | "mindsight";
```

- [ ] **Step 2: Create the Tekno scraper module**

Create `src/tekno.ts` with constants for the fixed Tekno URL, response interfaces for `pageProps.publicJobPostings`, `fetchAllJobs`, and `normalizeJob`. Use `company: "Tekno"`, `source: "mindsight"`, `externalId: String(job.id)`, and a public URL based on `publication_path_segment`.

- [ ] **Step 3: Wire Tekno into the runner**

Import `fetchAllJobs` and `normalizeJob` from `src/tekno.ts`. Add `fetchTeknoJobs` to `defaultScrapeDependencies`, fetch it in `runScrape`, and include `teknoJobs` in the combined `jobs` array.

- [ ] **Step 4: Verify TypeScript build**

Run: `pnpm build`

Expected: TypeScript exits successfully with no errors.

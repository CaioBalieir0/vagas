# Email Failed Sources Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send email notifications that include the names of any job sources that failed, even when no new jobs were found.

**Architecture:** Keep the existing runner flow and add a `failedSources` list beside the current `jobs` and `syncedSources` accumulators. Pass that list into the existing email sender and make the email sender responsible for subject/body formatting for jobs, failures, or both.

**Tech Stack:** Node.js, TypeScript, Resend, existing runner/database/email modules.

---

## File Structure

- Modify `src/runner.ts`: track failed source names and call the email sender when either new jobs or source failures exist.
- Modify `src/email.ts`: accept failed source names and format notification subjects/bodies for failure-only and combined notifications.
- Modify `docs/superpowers/specs/2026-08-10-email-failed-sources-design.md`: already created; no runtime change needed.

No automated tests will be added or run because `AGENTS.md` explicitly forbids that unless requested. Verification will use TypeScript compilation only.

## Task 1: Carry Failed Source Names Through Runner

**Files:**
- Modify: `src/runner.ts`

- [x] **Step 1: Update email dependency type**

Change `ScrapeDependencies.sendNewJobsEmail` from:

```ts
sendNewJobsEmail: (config: AppConfig, jobs: NormalizedJob[]) => Promise<void>;
```

to:

```ts
sendNewJobsEmail: (
  config: AppConfig,
  jobs: NormalizedJob[],
  failedSources: string[],
) => Promise<void>;
```

- [x] **Step 2: Update `fetchSourceJobs` return shape**

Change the return type from:

```ts
Promise<{ jobs: NormalizedJob[]; syncedSource: JobSource | null }>
```

to:

```ts
Promise<{ jobs: NormalizedJob[]; syncedSource: JobSource | null; failedSource: string | null }>
```

On success, return:

```ts
return {
  jobs: await sourceFetch.fetchJobs(config),
  syncedSource: sourceFetch.source,
  failedSource: null,
};
```

On failure, return:

```ts
return { jobs: [], syncedSource: null, failedSource: sourceFetch.name };
```

- [x] **Step 3: Accumulate failed sources in `runScrape`**

Add the accumulator after `syncedSources`:

```ts
const failedSources: string[] = [];
```

Inside the fetch loop, after syncing successful sources, add:

```ts
if (result.failedSource) {
  failedSources.push(result.failedSource);
}
```

- [x] **Step 4: Send email for jobs or failures**

Change:

```ts
if (newJobs.length > 0) {
  try {
    await dependencies.sendNewJobsEmail(config, newJobs);
```

to:

```ts
if (newJobs.length > 0 || failedSources.length > 0) {
  try {
    await dependencies.sendNewJobsEmail(config, newJobs, failedSources);
```

## Task 2: Format Failure Information In Email

**Files:**
- Modify: `src/email.ts`

- [x] **Step 1: Add failure formatting helper**

Add after `formatJobsByCompany`:

```ts
function formatFailedSources(failedSources: string[]): string {
  return [`Fontes que falharam:`, failedSources.join(", ")].join("\n");
}
```

- [x] **Step 2: Update subject builder**

Change `buildNewJobsEmailSubject` signature to:

```ts
export function buildNewJobsEmailSubject(
  jobs: NormalizedJob[],
  failedSources: string[] = [],
): string {
```

After computing `summary`, return failure-only subject when there are no jobs:

```ts
if (jobs.length === 0) {
  return `Falha ao consultar vagas: ${failedSources.join(", ")}`;
}
```

Then return combined subject when both exist:

```ts
if (failedSources.length > 0) {
  return `Novas vagas encontradas: ${summary}; falhas: ${failedSources.join(", ")}`;
}
```

Keep the original subject for jobs-only:

```ts
return `Novas vagas encontradas: ${summary}`;
```

- [x] **Step 3: Update email sender signature and empty guard**

Change:

```ts
export async function sendNewJobsEmail(
  config: AppConfig,
  jobs: NormalizedJob[],
): Promise<void> {
  if (jobs.length === 0) return;
```

to:

```ts
export async function sendNewJobsEmail(
  config: AppConfig,
  jobs: NormalizedJob[],
  failedSources: string[] = [],
): Promise<void> {
  if (jobs.length === 0 && failedSources.length === 0) return;
```

- [x] **Step 4: Build body sections conditionally**

Replace the `subject` and `text` construction with:

```ts
const subject = buildNewJobsEmailSubject(jobs, failedSources);
const textSections: string[] = [];

if (jobs.length > 0) {
  textSections.push(`Foram encontradas ${jobs.length} vaga(s) nova(s).`, "", formatJobsByCompany(jobs));
}

if (failedSources.length > 0) {
  if (textSections.length > 0) {
    textSections.push("");
  }

  textSections.push(formatFailedSources(failedSources));
}

const text = textSections.join("\n");
```

- [x] **Step 5: Include failure count in success log**

Change the final log metadata to:

```ts
log("info", "email_sent", "Email sent", {
  to: config.emailTo,
  jobs: jobs.length,
  failedSources: failedSources.length,
});
```

## Task 3: Compile Verification

**Files:**
- Read-only verification for `src/runner.ts` and `src/email.ts`

- [x] **Step 1: Run TypeScript build**

Run: `pnpm build`

Expected: command exits with status 0 and TypeScript emits no errors.

- [x] **Step 2: Review changed files**

Run: `git diff -- src/runner.ts src/email.ts docs/superpowers/specs/2026-08-10-email-failed-sources-design.md docs/superpowers/plans/2026-08-10-email-failed-sources.md`

Expected: diff is limited to the approved spec, this plan, and the email failure notification implementation.

## Self-Review

- Spec coverage: runner tracks all configured source failures; email sends for jobs, failures, or both; failure details are names only.
- Placeholder scan: no TBD/TODO placeholders remain.
- Type consistency: `failedSources` is consistently `string[]`; `sendNewJobsEmail` accepts the new argument with a default for direct callers.

# Resend Email Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send Resend emails to `caiobalieiro676@gmail.com` whenever a scraper run saves new jobs.

**Architecture:** Add Resend configuration to `AppConfig`, isolate email delivery in `src/email.ts`, and call it from `src/runner.ts` after `saveNewJobs` returns new jobs. Email failures are logged and do not make the scrape run fail.

**Tech Stack:** TypeScript, Node.js ESM, pnpm, Resend, Hono API, Docker Compose.

---

## File Structure

- Modify: `package.json` to add `resend`.
- Modify: `src/config.ts` to expose email config.
- Create: `src/email.ts` for Resend delivery and email body formatting.
- Modify: `src/runner.ts` to send emails only when new jobs are saved.
- Modify: `.env` and `.env.example` for email variables.
- Verify: `pnpm build`, `docker compose --env-file .env config`, `docker build -t caiobalieiro/vagas-api:test .`.

## Task 1: Add Resend Dependency

**Files:**
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`

- [ ] **Step 1: Install Resend**

Run: `pnpm add resend`

Expected: `package.json` includes `"resend"` under dependencies and `pnpm-lock.yaml` is updated.

## Task 2: Add Email Configuration

**Files:**
- Modify: `src/config.ts`
- Modify: `.env`
- Modify: `.env.example`

- [ ] **Step 1: Extend `AppConfig`**

Add these properties to `AppConfig`:

```ts
resendApiKey: string | null;
emailFrom: string | null;
emailTo: string;
```

- [ ] **Step 2: Load email variables**

Add these fields to the object returned by `loadConfig()`:

```ts
resendApiKey: process.env.RESEND_API_KEY || null,
emailFrom: process.env.EMAIL_FROM || null,
emailTo: process.env.EMAIL_TO || "caiobalieiro676@gmail.com",
```

- [ ] **Step 3: Update environment files**

Append to `.env` and `.env.example`:

```dotenv
RESEND_API_KEY=
EMAIL_FROM=
EMAIL_TO=caiobalieiro676@gmail.com
```

## Task 3: Add Email Module

**Files:**
- Create: `src/email.ts`

- [ ] **Step 1: Create `src/email.ts`**

```ts
import { Resend } from "resend";
import type { AppConfig } from "./config.js";
import type { NormalizedJob } from "./oracle.js";

function formatJob(job: NormalizedJob): string {
  return [
    `Titulo: ${job.title}`,
    `Local: ${job.location ?? "N/A"}`,
    `Data: ${job.postedDate ?? "N/A"}`,
    `Link: ${job.jobUrl}`,
  ].join("\n");
}

export async function sendNewJobsEmail(
  config: AppConfig,
  jobs: NormalizedJob[],
): Promise<void> {
  if (jobs.length === 0) return;

  if (!config.resendApiKey || !config.emailFrom) {
    console.log("Email skipped: RESEND_API_KEY or EMAIL_FROM is not configured");
    return;
  }

  const resend = new Resend(config.resendApiKey);
  const subject = `Novas vagas encontradas: ${jobs.length}`;
  const text = [
    `Foram encontradas ${jobs.length} vaga(s) nova(s).`,
    "",
    jobs.map(formatJob).join("\n\n---\n\n"),
  ].join("\n");

  const { error } = await resend.emails.send({
    from: config.emailFrom,
    to: config.emailTo,
    subject,
    text,
  });

  if (error) {
    throw new Error(error.message);
  }

  console.log(`Email sent to ${config.emailTo} jobs=${jobs.length}`);
}
```

## Task 4: Send Email From Runner

**Files:**
- Modify: `src/runner.ts`

- [ ] **Step 1: Import email sender**

Add:

```ts
import { sendNewJobsEmail } from "./email.js";
```

- [ ] **Step 2: Send after saving new jobs**

After `const newJobs = await saveNewJobs(pool, jobs);`, add:

```ts
if (newJobs.length > 0) {
  try {
    await sendNewJobsEmail(config, newJobs);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Email notification failed: ${message}`);
  }
}
```

## Task 5: Verify

**Files:**
- No new files.

- [ ] **Step 1: Build TypeScript**

Run: `pnpm build`

Expected: exits with code `0`.

- [ ] **Step 2: Validate Compose config**

Run: `docker compose --env-file .env config`

Expected: exits with code `0` and includes email variables under the API environment.

- [ ] **Step 3: Build Docker image**

Run: `docker build -t caiobalieiro/vagas-api:test .`

Expected: exits with code `0`.

---

## Self-Review

- Spec coverage: dependency, config, email module, runner integration, env docs, and verification are covered.
- Placeholder scan: no incomplete markers are present.
- Type consistency: `AppConfig`, `NormalizedJob`, and `sendNewJobsEmail` signatures match across tasks.

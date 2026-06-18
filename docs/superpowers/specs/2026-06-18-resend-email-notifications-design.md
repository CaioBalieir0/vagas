# Resend Email Notifications Design

## Goal

Send an email through Resend to `caiobalieiro676@gmail.com` whenever a scraper execution finds and saves new jobs.

## Current Context

The API runs continuously with Hono. `src/runner.ts` coordinates scraper runs, saves normalized jobs to Postgres, and knows how many new jobs were saved. This is the right place to trigger a notification because both scheduled and manual runs use the same runner.

## Application Design

Add a focused email module at `src/email.ts` that sends job notifications with Resend. The runner will call it after `saveNewJobs` only when `newJobs.length > 0`.

The notification email includes:

- Subject: `Novas vagas encontradas: <quantity>`.
- Recipient: `caiobalieiro676@gmail.com` by default.
- Body: title, location, posted date, and URL for each new job.

## Environment

Add these variables to `.env` and `.env.example`:

- `RESEND_API_KEY`: Resend API key.
- `EMAIL_FROM`: verified Resend sender address.
- `EMAIL_TO`: recipient address, default `caiobalieiro676@gmail.com`.

The production Resend API key stays in `/home/ubuntu/.app/.env` on the server. It is not stored in GitHub Actions secrets unless the workflow later needs to send email directly, which it does not for this design.

## Error Handling

Email delivery must not block job persistence. If Resend is not configured, the app logs that email was skipped. If Resend returns an error, the app logs the error and the scrape run still finishes successfully because jobs were already saved.

## Deploy Impact

The Docker image includes the new `resend` dependency. Docker Compose continues passing variables through `.env`. The deploy pipeline does not need structural changes because it already refreshes compose files and preserves the server `.env`.

## Verification

Verification should cover:

- TypeScript build succeeds.
- Docker image builds successfully.
- Compose config still renders.
- Local execution without `RESEND_API_KEY` does not crash.

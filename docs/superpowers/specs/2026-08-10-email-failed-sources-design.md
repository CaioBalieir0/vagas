# Email Failed Sources Design

## Goal

Include source fetch failures in the email notification flow for every configured job source, not only Oracle or Tekno. If no new jobs are found but one or more sources fail, still send an email listing the failed source names.

## Scope

- Track failed source names during a scrape run.
- Send one notification email when there are new jobs, failed sources, or both.
- Show only source names for failures, without technical error messages.
- Keep existing scrape behavior: a failed source is logged and skipped, while successful sources continue.

## Design

`fetchSourceJobs` will return the fetched jobs, the synced source when successful, and the failed source name when unsuccessful. `runScrape` will accumulate `failedSources` alongside `jobs` and `syncedSources`.

The email dependency will accept a third argument, `failedSources: string[]`. `runScrape` will call it when `newJobs.length > 0 || failedSources.length > 0`.

`sendNewJobsEmail` will build:

- A normal new-jobs message when jobs exist.
- A `Fontes que falharam` section when failures exist.
- A failure-only subject when no jobs exist, such as `Falha ao consultar vagas: oracle, tekno`.
- A combined subject when jobs and failures both exist.

## Sources

The failed source names come from the current runner source list: `oracle`, `gupy`, `embraer`, `tekno`, `liebherr`, `ashby`, `workday`, `jnj`, and `danfoss`.

## Error Handling

Technical error details remain in logs only. Emails include only the names of failed sources.

## Verification

Run TypeScript compilation after implementation. No automated tests will be added or run unless explicitly requested by the user.

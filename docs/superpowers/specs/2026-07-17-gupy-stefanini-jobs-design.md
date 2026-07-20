# Gupy Stefanini Jobs Design

## Goal

Save Gupy jobs for Stefanini now, while preparing the database and scraper flow to support other Gupy companies later. Keep Oracle working and send one combined email for all newly saved jobs.

## Architecture

Use a single generic `jobs` table for all sources. Oracle and Gupy remain separate scraper modules, but both normalize into one shared `NormalizedJob` shape. The runner fetches both sources, concatenates normalized jobs, saves only new rows, and sends one email containing all new jobs.

## Database

Create `jobs` with a composite uniqueness constraint across `source`, `company`, and `external_id`. Store common fields only: source, company, external ID, title, location, country, posted date, description, job URL, and found timestamp.

Existing `oracle_jobs` data is not migrated in this change. The table can remain unused so the current deployment can upgrade safely without destructive schema changes.

## Job Model

Create a shared job model in `src/jobs.ts`:

- `source`: provider name, initially `oracle` or `gupy`.
- `company`: company/group label, initially `oracle` or `stefanini`.
- `externalId`: provider-specific job ID.
- `id`: stable display ID composed from source, company, and external ID.
- Common display fields used by API and email.

Oracle normalization keeps the same visible data and adds source/company metadata.

Gupy normalization maps Stefanini positions into the shared model with `source: "gupy"` and `company: "stefanini"`.

## Gupy Fetching

Add `src/gupy.ts` with Stefanini hardcoded. The module fetches pages from Gupy's public jobs endpoint, follows the same page loop strategy as Oracle, and waits between pages using configurable page size and request delay defaults.

Configuration adds `GUPY_PAGE_SIZE` and `GUPY_REQUEST_DELAY`. The company slug remains fixed in code for this first version.

## Runner

The existing run coordinator remains unchanged. `createScrapeRunner` ensures schema, fetches Oracle jobs, fetches Stefanini/Gupy jobs, saves all normalized jobs, and sends one email if any new jobs were saved.

If either scraper fails, the run fails, matching the current Oracle-only behavior.

## Email

Send one email for all newly saved jobs. The subject groups counts by company, for example:

`Novas vagas encontradas: 3 oracle, 2 stefanini`

The body includes source and company for each job so the recipient can identify where each job came from.

## API

`GET /jobs` returns all jobs from the generic table ordered by newest discovery first. No filters are added in this change.

## Testing

Add `node:test` tests for:

- Saving and listing jobs through the new generic SQL.
- Formatting the grouped email subject.
- Normalizing Stefanini/Gupy jobs.

Run TypeScript build and the tests before considering the change complete.

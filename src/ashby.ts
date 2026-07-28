import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

const NUBANK_BOARD_URL = "https://api.ashbyhq.com/posting-api/job-board/nubank";
const NUBANK_ALLOWED_LOCATIONS = new Map([
  ["sao paulo", "São Paulo"],
  ["belo horizonte", "Belo Horizonte"],
]);

interface AshbyJobBoardResponse {
  jobs?: AshbyJob[];
}

export interface AshbyJob {
  id: string;
  title?: string;
  location?: string | null;
  secondaryLocations?: Array<{
    location?: string | null;
  }>;
  publishedAt?: string | null;
  isListed?: boolean;
  jobUrl?: string | null;
  descriptionPlain?: string | null;
  descriptionHtml?: string | null;
  address?: {
    postalAddress?: {
      addressCountry?: string | null;
    } | null;
  } | null;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function shouldIncludeJob(job: AshbyJob): boolean {
  return getAllowedLocations(job).length > 0;
}

function getAllowedLocations(job: AshbyJob): string[] {
  const locations = [
    job.location,
    ...(job.secondaryLocations ?? []).map((location) => location.location),
  ];

  return Array.from(
    new Set(
      locations
        .map((location) => NUBANK_ALLOWED_LOCATIONS.get(normalizeText(location)))
        .filter((location): location is string => Boolean(location)),
    ),
  );
}

export async function fetchAllJobs(_config: AppConfig): Promise<AshbyJob[]> {
  log("info", "ashby_jobs_fetching", "Fetching Ashby jobs", {
    company: "nubank",
  });

  const response = await fetch(NUBANK_BOARD_URL, {
    headers: { accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${NUBANK_BOARD_URL}`);
  }

  const data = (await response.json()) as AshbyJobBoardResponse;
  const jobs = (data.jobs ?? []).filter((job) => job.isListed !== false);
  const filteredJobs = jobs.filter(shouldIncludeJob);

  log("info", "ashby_jobs_fetched", "Fetched Ashby jobs", {
    company: "nubank",
    total: jobs.length,
    included: filteredJobs.length,
  });

  return filteredJobs;
}

export function normalizeJob(job: AshbyJob): NormalizedJob {
  return {
    id: buildJobId("ashby", "nubank", job.id),
    source: "ashby",
    company: "nubank",
    externalId: job.id,
    title: job.title ?? "Untitled",
    location: getAllowedLocations(job).join(", ") || null,
    country: job.address?.postalAddress?.addressCountry ?? null,
    postedDate: job.publishedAt ?? null,
    description: job.descriptionPlain ?? job.descriptionHtml ?? "",
    hotJob: false,
    trending: false,
    jobUrl: job.jobUrl ?? `https://jobs.ashbyhq.com/nubank/${job.id}`,
  };
}

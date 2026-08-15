import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

const TEKNO_COMPANY = "Tekno";
const TEKNO_LISTING_URL = "https://oportunidades.mindsight.com.br/tekno";
const TEKNO_PUBLIC_BASE_URL = "https://oportunidades.mindsight.com.br";

export interface TeknoJob {
  id: string | number;
  name?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  work_model?: string | null;
  hire_model?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  publication_path_segment?: string | null;
}

interface TeknoJobsResponse {
  props?: {
    pageProps?: {
      publicJobPostings?: TeknoJob[];
    };
  };
}

export function extractJobsFromHtml(html: string): TeknoJob[] {
  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/,
  );

  if (!match) {
    throw new Error("Tekno page does not include __NEXT_DATA__ jobs payload");
  }

  const data = JSON.parse(match[1]) as TeknoJobsResponse;
  return data.props?.pageProps?.publicJobPostings ?? [];
}

function buildLocation(job: TeknoJob): string | null {
  const parts = [job.city, job.state].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function buildDescription(job: TeknoJob): string {
  return [
    job.work_model ? `Modelo: ${job.work_model}` : null,
    job.hire_model ? `Contratação: ${job.hire_model}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function fetchAllJobs(_config: AppConfig): Promise<TeknoJob[]> {
  log("info", "tekno_jobs_fetching", "Fetching Tekno jobs", {
    company: TEKNO_COMPANY,
  });

  const response = await fetch(TEKNO_LISTING_URL, {
    headers: {
      accept: "text/html",
      "accept-language": "en",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${TEKNO_LISTING_URL}`);
  }

  const jobs = extractJobsFromHtml(await response.text());

  log("info", "tekno_jobs_fetched", "Fetched Tekno jobs", {
    company: TEKNO_COMPANY,
    total: jobs.length,
  });

  return jobs;
}

export function normalizeJob(job: TeknoJob): NormalizedJob {
  const externalId = String(job.id);

  return {
    id: buildJobId("mindsight", TEKNO_COMPANY, externalId),
    source: "mindsight",
    company: TEKNO_COMPANY,
    externalId,
    title: job.name ?? "Untitled",
    location: buildLocation(job),
    country: job.country ?? null,
    postedDate: job.created_at ?? job.updated_at ?? null,
    description: buildDescription(job),
    hotJob: false,
    trending: false,
    jobUrl: `${TEKNO_PUBLIC_BASE_URL}/tekno/${externalId}/`,
  };
}

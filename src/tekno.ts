import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

const TEKNO_COMPANY = "Tekno";
const TEKNO_LISTING_URL =
  "https://oportunidades.mindsight.com.br/_next/data/MG5TbWPtxyuoQwdHva2-4/pt/tekno.json?tenant=tekno&page=1&city=Guaratinguet%C3%A1";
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
  pageProps?: {
    publicJobPostings?: TeknoJob[];
  };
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
      accept: "application/json",
      "accept-language": "pt-BR,pt;q=0.9",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${TEKNO_LISTING_URL}`);
  }

  const data = (await response.json()) as TeknoJobsResponse;
  const jobs = data.pageProps?.publicJobPostings ?? [];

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

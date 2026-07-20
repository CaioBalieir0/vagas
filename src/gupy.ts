import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";

const STEFANINI_COMPANY = "stefanini";

export interface GupyJob {
  id: string | number;
  name?: string;
  title?: string;
  careerPageName?: string;
  careerPageUrl?: string;
  jobUrl?: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  publishedDate?: string | null;
  publicationDate?: string | null;
  description?: string | null;
}

interface GupyApiResponse {
  data?: GupyJob[];
  results?: GupyJob[];
  jobs?: GupyJob[];
  total?: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildLocation(job: GupyJob): string | null {
  const parts = [job.city, job.state].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function getJobs(data: GupyApiResponse): GupyJob[] {
  return data.data ?? data.results ?? data.jobs ?? [];
}

async function fetchJobsPage(
  config: AppConfig,
  offset: number,
): Promise<{ jobs: GupyJob[]; total: number | null }> {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(config.gupyPageSize),
  });
  const url = `https://${STEFANINI_COMPANY}.gupy.io/api/jobs?${params}`;
  const response = await fetch(url, { headers: { accept: "application/json" } });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  const data = (await response.json()) as GupyApiResponse;
  return { jobs: getJobs(data), total: data.total ?? null };
}

export async function fetchAllJobs(config: AppConfig): Promise<GupyJob[]> {
  const allJobs: GupyJob[] = [];
  let offset = 0;
  let total: number | null = null;

  while (true) {
    console.log(`Fetching Gupy jobs company=${STEFANINI_COMPANY} offset=${offset}`);
    const page = await fetchJobsPage(config, offset);

    if (total === null) {
      total = page.total;
      console.log(`Gupy jobs company=${STEFANINI_COMPANY} total=${total ?? "unknown"}`);
    }

    allJobs.push(...page.jobs);
    console.log(
      `Gupy jobs company=${STEFANINI_COMPANY} page_count=${page.jobs.length} accumulated=${allJobs.length}`,
    );

    if (page.jobs.length === 0) break;
    if (total !== null && allJobs.length >= total) break;

    offset += config.gupyPageSize;
    await sleep(config.gupyRequestDelay);
  }

  return allJobs;
}

export function normalizeJob(job: GupyJob): NormalizedJob {
  const externalId = String(job.id);

  return {
    id: buildJobId("gupy", STEFANINI_COMPANY, externalId),
    source: "gupy",
    company: STEFANINI_COMPANY,
    externalId,
    title: job.name ?? job.title ?? "Untitled",
    location: buildLocation(job),
    country: job.country ?? null,
    postedDate: job.publishedDate ?? job.publicationDate ?? null,
    description: job.description ?? "",
    hotJob: false,
    trending: false,
    jobUrl: job.jobUrl ?? `https://${STEFANINI_COMPANY}.gupy.io/jobs/${externalId}`,
  };
}

import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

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
  workplace?: {
    address?: {
      country?: string | null;
      stateShortName?: string | null;
      state?: string | null;
      city?: string | null;
    } | null;
    workplaceType?: string | null;
  } | null;
}

interface GupyNextData {
  props?: {
    pageProps?: {
      jobs?: GupyJob[];
    };
  };
}

function buildLocation(job: GupyJob): string | null {
  const address = job.workplace?.address;
  const city = job.city ?? address?.city;
  const state = job.state ?? address?.stateShortName ?? address?.state;
  const parts = [city, state].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function extractJobsFromHtml(html: string): GupyJob[] {
  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/,
  );

  if (!match) {
    throw new Error("Gupy page does not include __NEXT_DATA__ jobs payload");
  }

  const data = JSON.parse(match[1]) as GupyNextData;
  return data.props?.pageProps?.jobs ?? [];
}

async function fetchJobsPage(): Promise<GupyJob[]> {
  const url = `https://${STEFANINI_COMPANY}.gupy.io/`;
  const response = await fetch(url, { headers: { accept: "application/json" } });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  return extractJobsFromHtml(await response.text());
}

export async function fetchAllJobs(_config: AppConfig): Promise<GupyJob[]> {
  log("info", "gupy_jobs_fetching", "Fetching Gupy jobs", {
    company: STEFANINI_COMPANY,
  });
  const jobs = await fetchJobsPage();
  log("info", "gupy_jobs_fetched", "Fetched Gupy jobs", {
    company: STEFANINI_COMPANY,
    total: jobs.length,
  });

  return jobs;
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
    country: job.country ?? job.workplace?.address?.country ?? null,
    postedDate: job.publishedDate ?? job.publicationDate ?? null,
    description: job.description ?? "",
    hotJob: false,
    trending: false,
    jobUrl:
      job.jobUrl ??
      `https://${STEFANINI_COMPANY}.gupy.io/jobs/${externalId}?jobBoardSource=gupy_public_page`,
  };
}

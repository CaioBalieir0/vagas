import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

const LIEBHERR_COMPANY = "Liebherr";
const LIEBHERR_CITY_LABEL = "Guaratinguetá";
const LIEBHERR_PAGE_SIZE = 10;
const LIEBHERR_BASE_URL = "https://www.liebherr.com";
const LIEBHERR_DETAIL_PAGE_ID = "6613085";

export interface LiebherrJob {
  city?: { label?: string | null } | null;
  company?: { name?: string | null } | null;
  jobId: string;
  jobDetailPageUrl?: string | null;
  title?: string | null;
  workArea?: { label?: string | null } | null;
}

interface LiebherrApiResponse {
  jobs?: LiebherrJob[];
  total?: number;
}

function buildJobsUrl(offset: number): string {
  const params = new URLSearchParams({
    detailPageId: LIEBHERR_DETAIL_PAGE_ID,
    filter: "",
    term: "",
    jobcountry: "",
  });

  return `${LIEBHERR_BASE_URL}/_api/app/job/list_page/pt-br/${offset}/${LIEBHERR_PAGE_SIZE}?${params}`;
}

function isWantedJob(job: LiebherrJob): boolean {
  return job.city?.label === LIEBHERR_CITY_LABEL;
}

async function fetchJobsPage(offset: number): Promise<{ jobs: LiebherrJob[]; total: number | null }> {
  const url = buildJobsUrl(offset);
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "accept-language": "pt-BR,pt;q=0.9",
    },
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  const data = (await response.json()) as LiebherrApiResponse;
  return {
    jobs: data.jobs ?? [],
    total: data.total ?? null,
  };
}

export async function fetchAllJobs(_config: AppConfig): Promise<LiebherrJob[]> {
  const allJobs: LiebherrJob[] = [];
  let offset = 0;
  let total: number | null = null;

  while (true) {
    log("info", "liebherr_jobs_page_fetching", "Fetching Liebherr jobs page", {
      offset,
    });

    const page = await fetchJobsPage(offset);

    if (total === null) {
      total = page.total;
      log("info", "liebherr_jobs_total_found", "Liebherr jobs total found", {
        total: total ?? "unknown",
      });
    }

    allJobs.push(...page.jobs);
    log("info", "liebherr_jobs_page_fetched", "Fetched Liebherr jobs page", {
      pageCount: page.jobs.length,
      accumulated: allJobs.length,
    });

    if (page.jobs.length === 0) break;
    if (total !== null && allJobs.length >= total) break;

    offset += LIEBHERR_PAGE_SIZE;
  }

  return allJobs.filter(isWantedJob);
}

export function normalizeJob(job: LiebherrJob): NormalizedJob {
  const externalId = job.jobId;
  const companyName = job.company?.name ?? LIEBHERR_COMPANY;
  const description = [
    companyName ? `Empresa: ${companyName}` : null,
    job.workArea?.label ? `Área: ${job.workArea.label}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    id: buildJobId("liebherr", LIEBHERR_COMPANY, externalId),
    source: "liebherr",
    company: LIEBHERR_COMPANY,
    externalId,
    title: job.title ?? "Untitled",
    location: job.city?.label ?? null,
    country: "BR",
    postedDate: null,
    description,
    hotJob: false,
    trending: false,
    jobUrl: job.jobDetailPageUrl
      ? new URL(job.jobDetailPageUrl, LIEBHERR_BASE_URL).toString()
      : `${LIEBHERR_BASE_URL}/pt-br/j/carreira/ofertas-de-emprego/${externalId}-de-${LIEBHERR_DETAIL_PAGE_ID}`,
  };
}

import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

const DANFOSS_COMPANY = "Danfoss";
const DANFOSS_JOBS_URL = "https://jobs.danfoss.com/services/recruiting/v1/jobs";
const DANFOSS_PUBLIC_BASE_URL = "https://jobs.danfoss.com";
const DANFOSS_TARGET_CITY = "guaratingueta";

interface DanfossJobSearchResponse {
  jobSearchResult?: DanfossJobResult[];
  totalJobs?: number;
}

interface DanfossJobResult {
  response?: DanfossJob | null;
}

export interface DanfossJob {
  currency?: string[];
  filter2?: string[];
  filter3?: string[];
  id: string;
  jobLocationShort?: string[];
  unifiedStandardEnd?: string | null;
  unifiedStandardStart?: string | null;
  unifiedStandardTitle?: string | null;
  unifiedUrlTitle?: string | null;
  urlTitle?: string | null;
}

function normalizeCityName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getPrimaryLocation(job: DanfossJob): string | null {
  return job.jobLocationShort?.[0]?.trim() ?? null;
}

function isWantedJob(job: DanfossJob): boolean {
  const location = getPrimaryLocation(job);
  if (!location) return false;

  const city = location.split(",")[0] ?? location;
  return normalizeCityName(city) === DANFOSS_TARGET_CITY;
}

function buildPayload(pageNumber: number) {
  return {
    locale: "en_GB",
    pageNumber,
    sortBy: "",
    keywords: "",
    location: "",
    facetFilters: {
      jobLocationCountry: ["Brazil"],
    },
    brand: "",
    skills: [],
    categoryId: 0,
    alertId: "",
    rcmCandidateId: "",
  };
}

function buildDescription(job: DanfossJob): string {
  return [
    job.filter2?.length ? `Área: ${job.filter2.join(", ")}` : null,
    job.filter3?.length ? `Nível: ${job.filter3.join(", ")}` : null,
    job.unifiedStandardEnd ? `Encerramento: ${job.unifiedStandardEnd}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

function buildPublicJobUrl(job: DanfossJob): string {
  const title =
    job.urlTitle ??
    job.unifiedUrlTitle ??
    encodeURIComponent((job.unifiedStandardTitle ?? job.id).replace(/\s+/g, "-"));

  return `${DANFOSS_PUBLIC_BASE_URL}/job/${title}/${job.id}/`;
}

async function fetchJobsPage(pageNumber: number): Promise<{ jobs: DanfossJob[]; total: number }> {
  const response = await fetch(DANFOSS_JOBS_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify(buildPayload(pageNumber)),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${DANFOSS_JOBS_URL} page=${pageNumber}`);
  }

  const data = (await response.json()) as DanfossJobSearchResponse;
  return {
    jobs: (data.jobSearchResult ?? []).flatMap((item) => (item.response ? [item.response] : [])),
    total: data.totalJobs ?? 0,
  };
}

export async function fetchAllJobs(_config: AppConfig): Promise<DanfossJob[]> {
  const allJobs: DanfossJob[] = [];
  let pageNumber = 0;
  let total = 0;

  while (true) {
    log("info", "danfoss_jobs_page_fetching", "Fetching Danfoss jobs page", {
      pageNumber,
      country: "Brazil",
    });

    const page = await fetchJobsPage(pageNumber);
    const pageJobs = page.jobs;
    total = page.total;
    allJobs.push(...pageJobs);

    log("info", "danfoss_jobs_page_fetched", "Fetched Danfoss jobs page", {
      pageNumber,
      pageCount: pageJobs.length,
      accumulated: allJobs.length,
      total,
    });

    if (pageJobs.length === 0 || allJobs.length >= total) {
      break;
    }

    pageNumber += 1;
  }

  const wantedJobs = allJobs.filter(isWantedJob);
  log("info", "danfoss_jobs_fetched", "Fetched Danfoss jobs", {
    company: DANFOSS_COMPANY,
    total: wantedJobs.length,
    city: "Guaratinguetá",
  });

  return wantedJobs;
}

export function normalizeJob(job: DanfossJob): NormalizedJob {
  const externalId = job.id;

  return {
    id: buildJobId("danfoss", DANFOSS_COMPANY, externalId),
    source: "danfoss",
    company: DANFOSS_COMPANY,
    externalId,
    title: job.unifiedStandardTitle ?? "Untitled",
    location: getPrimaryLocation(job),
    country: "Brazil",
    postedDate: job.unifiedStandardStart ?? null,
    description: buildDescription(job),
    hotJob: false,
    trending: false,
    jobUrl: buildPublicJobUrl(job),
  };
}

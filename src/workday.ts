import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

const SANTANDER_COMPANY = "santander";
const SANTANDER_WORKDAY_BASE_URL =
  "https://santander.wd3.myworkdayjobs.com/wday/cxs/santander/SantanderCareers";
const SANTANDER_WORKDAY_JOBS_URL = `${SANTANDER_WORKDAY_BASE_URL}/jobs`;
const SANTANDER_PUBLIC_BASE_URL =
  "https://santander.wd3.myworkdayjobs.com/SantanderCareers";
const BRAZIL_COUNTRY_FACET_ID = "1a29bb1357b240ab99a2fa755cc87c0e";
const WORKDAY_SEARCH_TEXT = "technology";
const WORKDAY_PAGE_SIZE = 20;

interface WorkdayJobsResponse {
  total?: number;
  jobPostings?: WorkdayJobPosting[];
}

interface WorkdayJobPosting {
  title?: string;
  externalPath?: string;
  locationsText?: string | null;
  postedOn?: string | null;
  bulletFields?: string[];
}

interface WorkdayJobDetailResponse {
  jobPostingInfo?: WorkdayJobPostingInfo;
  hiringOrganization?: {
    name?: string | null;
  } | null;
}

interface WorkdayJobPostingInfo {
  id?: string;
  title?: string;
  jobDescription?: string | null;
  location?: string | null;
  postedOn?: string | null;
  startDate?: string | null;
  jobReqId?: string | null;
  jobPostingId?: string | null;
  country?: {
    descriptor?: string | null;
  } | null;
  externalUrl?: string | null;
}

export interface WorkdayJob {
  posting: WorkdayJobPosting;
  detail: WorkdayJobPostingInfo | null;
}

async function fetchJobsPage(offset: number): Promise<WorkdayJobsResponse> {
  const response = await fetch(SANTANDER_WORKDAY_JOBS_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      appliedFacets: {
        locationCountry: [BRAZIL_COUNTRY_FACET_ID],
      },
      limit: WORKDAY_PAGE_SIZE,
      offset,
      searchText: WORKDAY_SEARCH_TEXT,
    }),
  });

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} ${response.statusText} - ${SANTANDER_WORKDAY_JOBS_URL}`,
    );
  }

  return (await response.json()) as WorkdayJobsResponse;
}

async function fetchJobDetail(
  posting: WorkdayJobPosting,
): Promise<WorkdayJobPostingInfo | null> {
  if (!posting.externalPath) {
    return null;
  }

  const url = `${SANTANDER_WORKDAY_BASE_URL}${posting.externalPath}`;
  const response = await fetch(url, { headers: { accept: "application/json" } });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  const data = (await response.json()) as WorkdayJobDetailResponse;
  return data.jobPostingInfo ?? null;
}

function getExternalId(job: WorkdayJob): string {
  const { posting, detail } = job;
  return (
    detail?.jobReqId ??
    detail?.jobPostingId ??
    detail?.id ??
    posting.bulletFields?.[0] ??
    posting.externalPath ??
    posting.title ??
    "unknown"
  );
}

function buildPublicJobUrl(job: WorkdayJob): string {
  if (job.detail?.externalUrl) {
    return job.detail.externalUrl;
  }

  if (job.posting.externalPath) {
    return `${SANTANDER_PUBLIC_BASE_URL}${job.posting.externalPath}`;
  }

  return SANTANDER_PUBLIC_BASE_URL;
}

export async function fetchAllJobs(_config: AppConfig): Promise<WorkdayJob[]> {
  log("info", "workday_jobs_fetching", "Fetching Workday jobs", {
    company: SANTANDER_COMPANY,
    country: "Brazil",
    searchText: WORKDAY_SEARCH_TEXT,
  });

  const postings: WorkdayJobPosting[] = [];
  let total = 0;

  do {
    const page = await fetchJobsPage(postings.length);
    const pagePostings = page.jobPostings ?? [];

    total = page.total ?? postings.length + pagePostings.length;
    postings.push(...pagePostings);

    if (pagePostings.length === 0) {
      break;
    }
  } while (postings.length < total);

  const jobs: WorkdayJob[] = [];
  for (const posting of postings) {
    jobs.push({ posting, detail: await fetchJobDetail(posting) });
  }

  log("info", "workday_jobs_fetched", "Fetched Workday jobs", {
    company: SANTANDER_COMPANY,
    total: postings.length,
  });

  return jobs;
}

export function normalizeJob(job: WorkdayJob): NormalizedJob {
  const externalId = getExternalId(job);

  return {
    id: buildJobId("workday", SANTANDER_COMPANY, externalId),
    source: "workday",
    company: SANTANDER_COMPANY,
    externalId,
    title: job.detail?.title ?? job.posting.title ?? "Untitled",
    location: job.detail?.location ?? job.posting.locationsText ?? null,
    country: job.detail?.country?.descriptor ?? "Brazil",
    postedDate: job.detail?.startDate ?? job.detail?.postedOn ?? job.posting.postedOn ?? null,
    description: job.detail?.jobDescription ?? "",
    hotJob: false,
    trending: false,
    jobUrl: buildPublicJobUrl(job),
  };
}

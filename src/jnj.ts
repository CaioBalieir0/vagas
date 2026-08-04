import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

/*
 * J&J endpoint validation, 2026-08-03:
 * - `curl -s https://www.careers.jnj.com/en/jobs/` did not show Phenom markers
 *   (`cdn.phenompeople.com`, `/widgets`, or `refNum`). The page links to Workday.
 * - `curl -s -i -X POST https://www.careers.jnj.com/widgets ...` returned Cloudflare
 *   403 HTML, not a Phenom JSON payload.
 * - Workday CXS returned jobs and location facets:
 *   `curl -s -X POST https://jj.wd5.myworkdayjobs.com/wday/cxs/jj/JJ/jobs \
 *     -H "Content-Type: application/json" -H "Accept: application/json" \
 *     -d '{"appliedFacets":{},"limit":20,"offset":0,"searchText":""}'`
 * - The response facets included:
 *   São Paulo, Brazil => ab23c390dc351001cb133ce4840c0000 (12 jobs)
 *   São José dos Campos, São Paulo, Brazil => 22c0964533ff1001cb194fade4c20000 (4 jobs)
 * - Filtered payload below returned total 15:
 *   {"appliedFacets":{"locations":["ab23c390dc351001cb133ce4840c0000","22c0964533ff1001cb194fade4c20000"]},"limit":20,"offset":0,"searchText":""}
 * - Detail endpoint validation:
 *   `curl -s https://jj.wd5.myworkdayjobs.com/wday/cxs/jj/JJ/job/<externalPath>`
 *   returned `jobPostingInfo` with `jobReqId`, full HTML `jobDescription`, location,
 *   country, dates, and public `externalUrl`.
 */

const JNJ_COMPANY = "Johnson & Johnson";
const JNJ_WORKDAY_BASE_URL = "https://jj.wd5.myworkdayjobs.com/wday/cxs/jj/JJ";
const JNJ_WORKDAY_JOBS_URL = `${JNJ_WORKDAY_BASE_URL}/jobs`;
const JNJ_PUBLIC_BASE_URL = "https://jj.wd5.myworkdayjobs.com/JJ";
const JNJ_PAGE_SIZE = 20;
const JNJ_REQUEST_DELAY_MS = 2_000;
const JNJ_MAX_EMPTY_PAGE_RETRIES = 3;
const JNJ_LOCATION_IDS = [
  "ab23c390dc351001cb133ce4840c0000",
  "22c0964533ff1001cb194fade4c20000",
];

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

export interface JnjJob {
  posting: WorkdayJobPosting;
  detail: WorkdayJobPostingInfo | null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJobsPage(offset: number): Promise<WorkdayJobsResponse> {
  const response = await fetch(JNJ_WORKDAY_JOBS_URL, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      appliedFacets: {
        locations: JNJ_LOCATION_IDS,
      },
      limit: JNJ_PAGE_SIZE,
      offset,
      searchText: "",
    }),
  });

  if (!response.ok) {
    log("error", "jnj_jobs_page_http_error", "J&J jobs page HTTP error", {
      status: response.status,
      statusText: response.statusText,
      offset,
    });
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${JNJ_WORKDAY_JOBS_URL} offset=${offset}`);
  }

  return (await response.json()) as WorkdayJobsResponse;
}

async function fetchJobsPageWithRetry(offset: number): Promise<WorkdayJobsResponse> {
  for (let attempt = 1; attempt <= JNJ_MAX_EMPTY_PAGE_RETRIES; attempt += 1) {
    const page = await fetchJobsPage(offset);
    const total = page.total ?? 0;
    const jobs = page.jobPostings ?? [];

    if (jobs.length > 0 || total === 0 || offset >= total) {
      return page;
    }

    log("warn", "jnj_jobs_empty_page_retry", "Retrying empty J&J jobs page", {
      offset,
      total,
      attempt,
    });
    await sleep(JNJ_REQUEST_DELAY_MS * attempt);
  }

  return fetchJobsPage(offset);
}

async function fetchJobDetail(
  posting: WorkdayJobPosting,
): Promise<WorkdayJobPostingInfo | null> {
  if (!posting.externalPath) {
    return null;
  }

  const url = `${JNJ_WORKDAY_BASE_URL}${posting.externalPath}`;
  const response = await fetch(url, { headers: { accept: "application/json" } });

  if (!response.ok) {
    log("error", "jnj_job_detail_http_error", "J&J job detail HTTP error", {
      status: response.status,
      statusText: response.statusText,
      externalPath: posting.externalPath,
    });
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  const data = (await response.json()) as WorkdayJobDetailResponse;
  return data.jobPostingInfo ?? null;
}

function getExternalId(job: JnjJob): string {
  const { posting, detail } = job;
  return (
    detail?.jobReqId ??
    detail?.jobPostingId ??
    detail?.id ??
    posting.bulletFields?.[0] ??
    posting.externalPath?.match(/_([^/_]+)$/)?.[1] ??
    posting.externalPath ??
    posting.title ??
    "unknown"
  );
}

function buildPublicJobUrl(job: JnjJob): string {
  if (job.detail?.externalUrl) {
    return job.detail.externalUrl;
  }

  if (job.posting.externalPath) {
    return `${JNJ_PUBLIC_BASE_URL}${job.posting.externalPath}`;
  }

  return JNJ_PUBLIC_BASE_URL;
}

export async function fetchAllJobs(_config: AppConfig): Promise<JnjJob[]> {
  log("info", "jnj_jobs_fetching", "Fetching J&J jobs", {
    company: JNJ_COMPANY,
    locations: ["São Paulo, Brazil", "São José dos Campos, São Paulo, Brazil"],
  });

  const postings: WorkdayJobPosting[] = [];
  let total = 0;

  do {
    const page = await fetchJobsPageWithRetry(postings.length);
    const pagePostings = page.jobPostings ?? [];

    total = page.total ?? postings.length + pagePostings.length;
    postings.push(...pagePostings);

    log("info", "jnj_jobs_page_fetched", "Fetched J&J jobs page", {
      pageCount: pagePostings.length,
      accumulated: postings.length,
      total,
    });

    if (pagePostings.length === 0) {
      break;
    }

    if (postings.length < total) {
      await sleep(JNJ_REQUEST_DELAY_MS);
    }
  } while (postings.length < total);

  const jobs: JnjJob[] = [];
  for (const posting of postings) {
    jobs.push({ posting, detail: await fetchJobDetail(posting) });

    if (jobs.length < postings.length) {
      await sleep(JNJ_REQUEST_DELAY_MS);
    }
  }

  log("info", "jnj_jobs_fetched", "Fetched J&J jobs", {
    company: JNJ_COMPANY,
    total: jobs.length,
  });

  return jobs;
}

export function normalizeJob(job: JnjJob): NormalizedJob {
  const externalId = getExternalId(job);

  return {
    id: buildJobId("jnj", JNJ_COMPANY, externalId),
    source: "jnj",
    company: JNJ_COMPANY,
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

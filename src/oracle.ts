import { randomUUID } from "crypto";
import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";
import { apiDurationSeconds, apiErrorsTotal } from "./metrics.js";

export interface OracleJob {
  Id: string;
  Title: string;
  PrimaryLocation: string;
  PrimaryLocationCountry: string;
  PostedDate: string;
  ShortDescriptionStr?: string;
  HotJobFlag?: boolean;
  TrendingFlag?: boolean;
  ExternalJobURL?: string;
}

interface OracleApiResponse {
  items: Array<{
    TotalJobsCount: number;
    requisitionList: OracleJob[];
  }>;
  hasMore: boolean;
}

function buildHeaders() {
  return {
    "ora-irc-cx-userid": randomUUID(),
    "ora-irc-language": "en",
    "content-type": "application/vnd.oracle.adf.resourceitem+json;charset=utf-8",
    accept: "application/json",
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJobsPage(
  config: AppConfig,
  offset: number,
): Promise<{ jobs: OracleJob[]; total: number; hasMore: boolean }> {
  const finderParts = [
    `siteNumber=${config.oracleSiteNumber}`,
    "facetsList=LOCATIONS;WORK_LOCATIONS;WORKPLACE_TYPES;TITLES;CATEGORIES;ORGANIZATIONS;POSTING_DATES;FLEX_FIELDS",
    `limit=${config.oraclePageSize}`,
    `offset=${offset}`,
    `locationId=${config.oracleLocationId}`,
    "sortBy=POSTING_DATES_DESC",
    config.oracleKeyword ? `keyword=${config.oracleKeyword}` : "",
  ]
    .filter(Boolean)
    .join(",");

  const params = new URLSearchParams({
    onlyData: "true",
    expand: [
      "requisitionList.workLocation",
      "requisitionList.otherWorkLocations",
      "requisitionList.secondaryLocations",
      "flexFieldsFacet.values",
      "requisitionList.requisitionFlexFields",
    ].join(","),
    finder: `findReqs;${finderParts}`,
  });

  const url = `https://${config.oracleDomain}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?${params}`;
  const endTimer = apiDurationSeconds.startTimer();
  let response: Response;

  try {
    response = await fetch(url, { headers: buildHeaders() });
  } catch (error) {
    apiErrorsTotal.inc({ status_code: "network_error" });
    endTimer();
    throw error;
  }

  if (!response.ok) {
    endTimer();
    apiErrorsTotal.inc({ status_code: String(response.status) });
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  const data = (await response.json()) as OracleApiResponse;
  endTimer();
  const item = data.items?.[0];

  if (!item) return { jobs: [], total: 0, hasMore: false };

  return {
    jobs: item.requisitionList ?? [],
    total: item.TotalJobsCount ?? 0,
    hasMore: data.hasMore,
  };
}

export async function fetchAllJobs(config: AppConfig): Promise<OracleJob[]> {
  const allJobs: OracleJob[] = [];
  let offset = 0;
  let total: number | null = null;

  while (true) {
    log("info", "oracle_jobs_page_fetching", "Fetching Oracle jobs page", { offset });
    const page = await fetchJobsPage(config, offset);

    if (total === null) {
      total = page.total;
      log("info", "oracle_jobs_total_found", "Oracle jobs total found", { total });
    }

    allJobs.push(...page.jobs);
    log("info", "oracle_jobs_page_fetched", "Fetched Oracle jobs page", {
      pageCount: page.jobs.length,
      accumulated: allJobs.length,
    });

    if (!page.hasMore || page.jobs.length === 0) break;

    offset += config.oraclePageSize;
    await sleep(config.oracleRequestDelay);
  }

  return allJobs;
}

export function normalizeJob(job: OracleJob): NormalizedJob {
  return {
    id: buildJobId("oracle", "oracle", job.Id),
    source: "oracle",
    company: "oracle",
    externalId: job.Id,
    title: job.Title,
    location: job.PrimaryLocation ?? null,
    country: job.PrimaryLocationCountry ?? null,
    postedDate: job.PostedDate ?? null,
    description: job.ShortDescriptionStr ?? "",
    hotJob: job.HotJobFlag ?? false,
    trending: job.TrendingFlag ?? false,
    jobUrl:
      job.ExternalJobURL ??
      `https://careers.oracle.com/en/sites/jobsearch/job/${job.Id}`,
  };
}

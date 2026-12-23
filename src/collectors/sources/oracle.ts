import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "crypto";
import type { AppConfig } from "../../config.js";
import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import type { Metrics } from "../../infrastructure/metrics.js";
import { BaseJobCollector } from "../collector.js";
import { HttpError, type HttpClient } from "../http-client.js";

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

export class OracleCollector extends BaseJobCollector<OracleJob> {
  readonly name = "oracle";
  readonly source = "oracle";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
    private readonly config: AppConfig,
    private readonly metrics: Metrics,
  ) {
    super();
  }

  private async fetchJobsPage(
    offset: number,
  ): Promise<{ jobs: OracleJob[]; total: number; hasMore: boolean }> {
    const finderParts = [
      `siteNumber=${this.config.oracleSiteNumber}`,
      "facetsList=LOCATIONS;WORK_LOCATIONS;WORKPLACE_TYPES;TITLES;CATEGORIES;ORGANIZATIONS;POSTING_DATES;FLEX_FIELDS",
      `limit=${this.config.oraclePageSize}`,
      `offset=${offset}`,
      `locationId=${this.config.oracleLocationId}`,
      "sortBy=POSTING_DATES_DESC",
      this.config.oracleKeyword ? `keyword=${this.config.oracleKeyword}` : "",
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

    const url = `https://${this.config.oracleDomain}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?${params}`;
    const endTimer = this.metrics.apiDurationSeconds.startTimer();
    let response: Response;

    try {
      response = await this.http.request(url, { headers: buildHeaders() });
    } catch (error) {
      const status = error instanceof HttpError ? String(error.response.status) : "network_error";
      this.metrics.apiErrorsTotal.inc({ status_code: status });
      endTimer();
      throw error;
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

  protected async fetchJobs(): Promise<OracleJob[]> {
    const allJobs: OracleJob[] = [];
    let offset = 0;
    let total: number | null = null;

    while (true) {
      this.logger.log("info", "oracle_jobs_page_fetching", "Fetching Oracle jobs page", { offset });
      const page = await this.fetchJobsPage(offset);

      if (total === null) {
        total = page.total;
        this.logger.log("info", "oracle_jobs_total_found", "Oracle jobs total found", { total });
      }

      allJobs.push(...page.jobs);
      this.logger.log("info", "oracle_jobs_page_fetched", "Fetched Oracle jobs page", {
        pageCount: page.jobs.length,
        accumulated: allJobs.length,
      });

      if (!page.hasMore || page.jobs.length === 0) break;

      offset += this.config.oraclePageSize;
      await delay(this.config.oracleRequestDelay);
    }

    return allJobs;
  }

  protected normalizeJob(job: OracleJob): NormalizedJob {
    return {
      id: buildJobId(this.source, "oracle", job.Id),
      source: this.source,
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
}

import { setTimeout as delay } from "node:timers/promises";
import { buildJobId, type JobSource, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import { BaseJobCollector } from "../collector.js";
import { HttpError, type HttpClient } from "../http-client.js";

interface WorkdayOptions {
  source: JobSource;
  company: string;
  label: string;
  baseUrl: string;
  publicUrl: string;
  facets: Record<string, string[]>;
  searchText: string;
  logContext: Record<string, unknown>;
  logPages?: boolean;
  requestDelay?: number;
  emptyPageRetries?: number;
  idFromPath?: (path: string | undefined) => string | undefined;
}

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

interface WorkdayJob {
  posting: WorkdayJobPosting;
  detail: WorkdayJobPostingInfo | null;
}

const RATE_LIMIT_BACKOFF_MS = [5_000, 10_000];
const MAX_RATE_LIMIT_WAIT_MS = 30_000;

export class WorkdayCollector extends BaseJobCollector<WorkdayJob> {
  readonly name: string;
  readonly source: JobSource;

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
    private readonly options: WorkdayOptions,
  ) {
    super();
    this.name = options.source;
    this.source = options.source;
  }

  private async request(url: string, init: RequestInit, context = url): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.http.request(url, init, context);
      } catch (error) {
        if (!(error instanceof HttpError)) {
          throw error;
        }

        if (error.response.headers.get("cf-mitigated") === "challenge") {
          this.logger.log("warn", `${this.name}_cloudflare_challenge`, `${this.options.label} request received a Cloudflare security challenge`, {
            context,
            status: error.response.status,
          });
          throw error;
        }

        const backoff = RATE_LIMIT_BACKOFF_MS[attempt];
        if (error.response.status !== 429 || backoff === undefined) {
          throw error;
        }

        const retryAfter = error.response.headers.get("retry-after");
        let requestedWait = 0;
        if (retryAfter !== null) {
          requestedWait = /^\d+$/.test(retryAfter)
            ? Number(retryAfter) * 1_000
            : Date.parse(retryAfter) - Date.now();
        }
        const waitMs = Math.max(backoff, requestedWait || 0);
        if (waitMs > MAX_RATE_LIMIT_WAIT_MS) {
          throw error;
        }

        this.logger.log("warn", `${this.name}_rate_limited`, `Retrying ${this.options.label} request after HTTP 429`, {
          context,
          waitMs,
        });
        await error.response.body?.cancel();
        await delay(waitMs);
      }
    }
  }

  private async fetchJobsPage(offset: number): Promise<WorkdayJobsResponse> {
    const url = `${this.options.baseUrl}/jobs`;
    try {
      const response = await this.request(url, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({
          appliedFacets: this.options.facets,
          limit: 20,
          offset,
          searchText: this.options.searchText,
        }),
      }, this.options.logPages ? `${url} offset=${offset}` : url);
      return (await response.json()) as WorkdayJobsResponse;
    } catch (error) {
      if (this.options.logPages && error instanceof HttpError) {
        this.logger.log("error", `${this.name}_jobs_page_http_error`, `${this.options.label} jobs page HTTP error`, {
          status: error.response.status,
          statusText: error.response.statusText,
          offset,
        });
      }
      throw error;
    }
  }

  private async fetchJobsPageWithRetry(offset: number): Promise<WorkdayJobsResponse> {
    for (let attempt = 1; attempt <= (this.options.emptyPageRetries ?? 0); attempt += 1) {
      const page = await this.fetchJobsPage(offset);
      const total = page.total ?? 0;
      const jobs = page.jobPostings ?? [];

      if (jobs.length > 0 || total === 0 || offset >= total) {
        return page;
      }

      this.logger.log("warn", `${this.name}_jobs_empty_page_retry`, `Retrying empty ${this.options.label} jobs page`, {
        offset,
        total,
        attempt,
      });
      await delay((this.options.requestDelay ?? 0) * attempt);
    }

    return this.fetchJobsPage(offset);
  }

  private async fetchJobDetail(
    posting: WorkdayJobPosting,
  ): Promise<WorkdayJobPostingInfo | null> {
    if (!posting.externalPath) {
      return null;
    }

    const url = `${this.options.baseUrl}${posting.externalPath}`;
    try {
      const response = await this.request(url, { headers: { accept: "application/json" } });
      const data = (await response.json()) as WorkdayJobDetailResponse;
      return data.jobPostingInfo ?? null;
    } catch (error) {
      if (this.options.logPages && error instanceof HttpError) {
        this.logger.log("error", `${this.name}_job_detail_http_error`, `${this.options.label} job detail HTTP error`, {
          status: error.response.status,
          statusText: error.response.statusText,
          externalPath: posting.externalPath,
        });
      }
      throw error;
    }
  }

  private getExternalId(job: WorkdayJob): string {
    const { posting, detail } = job;
    return (
      detail?.jobReqId ??
      detail?.jobPostingId ??
      detail?.id ??
      posting.bulletFields?.[0] ??
      this.options.idFromPath?.(posting.externalPath) ??
      posting.externalPath ??
      posting.title ??
      "unknown"
    );
  }

  private buildPublicJobUrl(job: WorkdayJob): string {
    if (job.detail?.externalUrl) {
      return job.detail.externalUrl;
    }

    if (job.posting.externalPath) {
      return `${this.options.publicUrl}${job.posting.externalPath}`;
    }

    return this.options.publicUrl;
  }

  protected async fetchJobs(): Promise<WorkdayJob[]> {
    this.logger.log("info", `${this.name}_jobs_fetching`, `Fetching ${this.options.label} jobs`, {
      company: this.options.company,
      ...this.options.logContext,
    });

    const postings: WorkdayJobPosting[] = [];
    let total = 0;

    do {
      const page = await this.fetchJobsPageWithRetry(postings.length);
      const pagePostings = page.jobPostings ?? [];

      total = page.total ?? postings.length + pagePostings.length;
      postings.push(...pagePostings);

      if (this.options.logPages) {
        this.logger.log("info", `${this.name}_jobs_page_fetched`, `Fetched ${this.options.label} jobs page`, {
          pageCount: pagePostings.length,
          accumulated: postings.length,
          total,
        });
      }

      if (pagePostings.length === 0) {
        break;
      }

      if (this.options.requestDelay && postings.length < total) {
        await delay(this.options.requestDelay);
      }
    } while (postings.length < total);

    const jobs: WorkdayJob[] = [];
    for (const posting of postings) {
      jobs.push({ posting, detail: await this.fetchJobDetail(posting) });

      if (this.options.requestDelay && jobs.length < postings.length) {
        await delay(this.options.requestDelay);
      }
    }

    this.logger.log("info", `${this.name}_jobs_fetched`, `Fetched ${this.options.label} jobs`, {
      company: this.options.company,
      total: jobs.length,
    });

    return jobs;
  }

  protected normalizeJob(job: WorkdayJob): NormalizedJob {
    const externalId = this.getExternalId(job);

    return {
      id: buildJobId(this.source, this.options.company, externalId),
      source: this.source,
      company: this.options.company,
      externalId,
      title: job.detail?.title ?? job.posting.title ?? "Untitled",
      location: job.detail?.location ?? job.posting.locationsText ?? null,
      country: job.detail?.country?.descriptor ?? "Brazil",
      postedDate: job.detail?.startDate ?? job.detail?.postedOn ?? job.posting.postedOn ?? null,
      description: job.detail?.jobDescription ?? "",
      hotJob: false,
      trending: false,
      jobUrl: this.buildPublicJobUrl(job),
    };
  }
}

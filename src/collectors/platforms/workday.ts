import { setTimeout as delay } from "node:timers/promises";
import { buildJobId, type JobSource, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import type { CollectionResult, JobCollector } from "../collector.js";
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
  allowPartialDetails?: boolean;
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

export class WorkdayCollector implements JobCollector {
  readonly name: string;
  readonly source: JobSource;

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
    private readonly options: WorkdayOptions,
  ) {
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
      const page = (await response.json()) as WorkdayJobsResponse;
      if (this.options.allowPartialDetails && (
        typeof page?.total !== "number" || !Number.isSafeInteger(page.total) || page.total < 0 ||
        (!Array.isArray(page.jobPostings) && !(page.total === 0 && page.jobPostings === undefined))
      )) {
        throw new Error(`Invalid ${this.options.label} listing at offset ${offset}`);
      }
      return page;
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
      const detail = data.jobPostingInfo ?? null;
      if (this.options.allowPartialDetails &&
        !(typeof detail?.jobDescription === "string" && detail.jobDescription.trim())) {
        return null;
      }
      return detail;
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

  private getListingId(posting: WorkdayJobPosting): string {
    const id = posting.bulletFields?.[0] || this.options.idFromPath?.(posting.externalPath);
    if (!id) {
      throw new Error(`Missing requisition ID in ${this.options.label} listing`);
    }
    return id;
  }

  private getExternalId(job: WorkdayJob): string {
    const { posting, detail } = job;
    if (this.options.allowPartialDetails) return this.getListingId(posting);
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

  async collect(): Promise<CollectionResult> {
    this.logger.log("info", `${this.name}_jobs_fetching`, `Fetching ${this.options.label} jobs`, {
      company: this.options.company,
      ...this.options.logContext,
    });

    const postings: WorkdayJobPosting[] = [];
    const seenPostings = new Set<string>();
    let total = 0;

    do {
      const page = await this.fetchJobsPageWithRetry(postings.length);
      const pagePostings = page.jobPostings ?? [];

      if (this.options.allowPartialDetails) {
        for (const posting of pagePostings) {
          const listingId = this.getListingId(posting);
          const postingKey = posting.externalPath || listingId;
          if (seenPostings.has(postingKey)) {
            throw new Error(`Repeated posting in ${this.options.label} listing at offset ${postings.length}`);
          }
          seenPostings.add(postingKey);
        }
      }

      const reportedTotal = page.total ?? postings.length + pagePostings.length;
      total = this.options.allowPartialDetails ? Math.max(total, reportedTotal) : reportedTotal;
      postings.push(...pagePostings);

      if (this.options.logPages) {
        this.logger.log("info", `${this.name}_jobs_page_fetched`, `Fetched ${this.options.label} jobs page`, {
          pageCount: pagePostings.length,
          accumulated: postings.length,
          total,
        });
      }

      if (pagePostings.length === 0) {
        if (this.options.allowPartialDetails && postings.length < total) {
          throw new Error(`Incomplete ${this.options.label} listing at offset ${postings.length}`);
        }
        break;
      }

      if (this.options.requestDelay && postings.length < total) {
        await delay(this.options.requestDelay);
      }
    } while (postings.length < total);

    const jobs: NormalizedJob[] = [];
    const detailedJobs = new Map<string, NormalizedJob>();
    let missingDetails = 0;
    let firstDetailError: string | null = null;
    let stopFetchingDetails = false;

    for (const posting of postings) {
      let detail: WorkdayJobPostingInfo | null = null;
      if (!stopFetchingDetails) {
        try {
          detail = await this.fetchJobDetail(posting);
        } catch (error) {
          if (!this.options.allowPartialDetails) {
            throw error;
          }
          firstDetailError ??= error instanceof Error ? error.message : String(error);
          stopFetchingDetails = error instanceof HttpError && (
            error.response.status === 429 || error.response.headers.get("cf-mitigated") === "challenge"
          );
        }
      }

      const job = this.normalizeJob({ posting, detail });
      jobs.push(job);
      if (detail) {
        detailedJobs.set(job.id, job);
      } else {
        missingDetails += 1;
      }

      if (!stopFetchingDetails && this.options.requestDelay && jobs.length < postings.length) {
        await delay(this.options.requestDelay);
      }
    }

    this.logger.log("info", `${this.name}_jobs_fetched`, `Fetched ${this.options.label} jobs`, {
      company: this.options.company,
      total: jobs.length,
    });

    if (!this.options.allowPartialDetails) {
      return jobs;
    }

    const warning = missingDetails > 0
      ? `${missingDetails} of ${jobs.length} ${this.options.label} postings missing details${firstDetailError ? `: ${firstDetailError}` : ""}`
      : null;
    return {
      jobs: jobs.map((job) => detailedJobs.get(job.id) ?? job),
      detailedJobIds: [...detailedJobs.keys()],
      warning,
    };
  }

  private normalizeJob(job: WorkdayJob): NormalizedJob {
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

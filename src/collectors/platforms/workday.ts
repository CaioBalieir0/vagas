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
  listingMode?: "with-optional-details" | "listing-only";
  listingLocationPattern?: RegExp;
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
const REQUEST_TIMEOUT_MS = 15_000;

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
        const response = await this.http.request(url, {
          ...init,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }, context);
        if (response.headers.get("cf-mitigated") === "challenge") {
          throw new HttpError(response, context);
        }
        return response;
      } catch (error) {
        if (!(error instanceof HttpError)) {
          throw error;
        }

        const { response } = error;
        await response.body?.cancel().catch(() => {});
        if (response.headers.get("cf-mitigated") === "challenge") {
          this.logger.log("warn", `${this.name}_cloudflare_challenge`, `${this.options.label} request received a Cloudflare security challenge`, {
            context,
            status: response.status,
            ray: response.headers.get("cf-ray"),
          });
          throw error;
        }

        const backoff = RATE_LIMIT_BACKOFF_MS[attempt];
        if (response.status !== 429 || backoff === undefined) {
          throw error;
        }

        const retryAfter = response.headers.get("retry-after");
        let requestedWait = 0;
        if (retryAfter !== null) {
          requestedWait = /^\d+$/.test(retryAfter)
            ? Number(retryAfter) * 1_000
            : Date.parse(retryAfter) - Date.now();
        }
        if (requestedWait > MAX_RATE_LIMIT_WAIT_MS) {
          throw error;
        }
        const waitMs = Math.max(backoff + Math.floor(Math.random() * 1_000), requestedWait || 0);

        this.logger.log("warn", `${this.name}_rate_limited`, `Retrying ${this.options.label} request after HTTP 429`, {
          context,
          waitMs,
        });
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
      if (this.options.listingMode && (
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
      if (this.options.listingMode === "with-optional-details" &&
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
    if (this.options.listingMode) return this.getListingId(posting);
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

      if (this.options.listingMode) {
        const pageKeys = pagePostings.map((posting) => {
          const listingId = this.getListingId(posting);
          return posting.externalPath || listingId;
        });
        if (pageKeys.some((key) => seenPostings.has(key))) {
          throw new Error(`Repeated posting in ${this.options.label} listing at offset ${postings.length}`);
        }
        for (const key of pageKeys) {
          seenPostings.add(key);
        }
      }

      const reportedTotal = page.total ?? postings.length + pagePostings.length;
      total = this.options.listingMode ? Math.max(total, reportedTotal) : reportedTotal;
      postings.push(...pagePostings);

      if (this.options.logPages) {
        this.logger.log("info", `${this.name}_jobs_page_fetched`, `Fetched ${this.options.label} jobs page`, {
          pageCount: pagePostings.length,
          accumulated: postings.length,
          total,
        });
      }

      if (pagePostings.length === 0) {
        if (this.options.listingMode && postings.length < total) {
          throw new Error(`Incomplete ${this.options.label} listing at offset ${postings.length}`);
        }
        break;
      }

      if (this.options.requestDelay && postings.length < total) {
        await delay(this.options.requestDelay);
      }
    } while (postings.length < total);

    if (this.options.listingMode === "listing-only") {
      const jobs = new Map<string, NormalizedJob>();
      for (const posting of postings) {
        if (this.options.listingLocationPattern &&
          !this.options.listingLocationPattern.test(posting.locationsText ?? "")) {
          continue;
        }
        if (typeof posting.title !== "string" || !posting.title.trim() ||
          typeof posting.externalPath !== "string" || !posting.externalPath.startsWith("/job/")) {
          throw new Error(`Missing title or job link in ${this.options.label} listing`);
        }
        const job = this.normalizeJob({ posting, detail: null });
        jobs.set(job.id, job);
      }
      this.logger.log("info", `${this.name}_jobs_fetched`, `Fetched ${this.options.label} jobs`, {
        company: this.options.company,
        total: jobs.size,
      });
      return [...jobs.values()];
    }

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
          if (this.options.listingMode !== "with-optional-details") {
            throw error;
          }
          firstDetailError ??= error instanceof Error ? error.message : String(error);
          stopFetchingDetails = error instanceof HttpError && (
            [401, 403, 429].includes(error.response.status) ||
            error.response.headers.get("cf-mitigated") === "challenge"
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

    if (this.options.listingMode !== "with-optional-details") {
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

import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import { BaseJobCollector } from "../collector.js";
import type { HttpClient } from "../http-client.js";
import { normalizeText } from "../filters.js";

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

function getPrimaryLocation(job: DanfossJob): string | null {
  return job.jobLocationShort?.[0]?.trim() ?? null;
}

function isWantedJob(job: DanfossJob): boolean {
  const location = getPrimaryLocation(job);
  if (!location) return false;

  const city = location.split(",")[0] ?? location;
  return normalizeText(city).trim() === DANFOSS_TARGET_CITY;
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

export class DanfossCollector extends BaseJobCollector<DanfossJob> {
  readonly name = "danfoss";
  readonly source = "danfoss";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
  ) {
    super();
  }

  private async fetchJobsPage(pageNumber: number): Promise<{ jobs: DanfossJob[]; total: number }> {
    const response = await this.http.request(DANFOSS_JOBS_URL, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify(buildPayload(pageNumber)),
    }, `${DANFOSS_JOBS_URL} page=${pageNumber}`);

    const data = (await response.json()) as DanfossJobSearchResponse;
    return {
      jobs: (data.jobSearchResult ?? []).flatMap((item) => (item.response ? [item.response] : [])),
      total: data.totalJobs ?? 0,
    };
  }

  protected async fetchJobs(): Promise<DanfossJob[]> {
    const allJobs: DanfossJob[] = [];
    let pageNumber = 0;

    while (true) {
      this.logger.log("info", "danfoss_jobs_page_fetching", "Fetching Danfoss jobs page", {
        pageNumber,
        country: "Brazil",
      });

      const page = await this.fetchJobsPage(pageNumber);
      const pageJobs = page.jobs;
      const total = page.total;
      allJobs.push(...pageJobs);

      this.logger.log("info", "danfoss_jobs_page_fetched", "Fetched Danfoss jobs page", {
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

    return allJobs;
  }

  protected override logFilterResult(_total: number, included: number): void {
    this.logger.log("info", "danfoss_jobs_fetched", "Fetched Danfoss jobs", {
      company: DANFOSS_COMPANY,
      total: included,
      city: "Guaratinguetá",
    });
  }

  protected override shouldInclude(job: DanfossJob): boolean {
    return isWantedJob(job);
  }

  protected normalizeJob(job: DanfossJob): NormalizedJob {
    const externalId = job.id;

    return {
      id: buildJobId(this.source, DANFOSS_COMPANY, externalId),
      source: this.source,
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
}

import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import { BaseJobCollector } from "../collector.js";
import type { HttpClient } from "../http-client.js";
import { normalizeText } from "../filters.js";

const NUBANK_BOARD_URL = "https://api.ashbyhq.com/posting-api/job-board/nubank";
const NUBANK_ALLOWED_LOCATIONS = new Map([
  ["sao paulo", "São Paulo"],
  ["belo horizonte", "Belo Horizonte"],
]);

interface AshbyJobBoardResponse {
  jobs?: AshbyJob[];
}

export interface AshbyJob {
  id: string;
  title?: string;
  location?: string | null;
  secondaryLocations?: Array<{
    location?: string | null;
  }>;
  publishedAt?: string | null;
  isListed?: boolean;
  jobUrl?: string | null;
  descriptionPlain?: string | null;
  descriptionHtml?: string | null;
  address?: {
    postalAddress?: {
      addressCountry?: string | null;
    } | null;
  } | null;
}

function shouldIncludeJob(job: AshbyJob): boolean {
  return getAllowedLocations(job).length > 0;
}

function getAllowedLocations(job: AshbyJob): string[] {
  const locations = [
    job.location,
    ...(job.secondaryLocations ?? []).map((location) => location.location),
  ];

  return Array.from(
    new Set(
      locations
        .map((location) => NUBANK_ALLOWED_LOCATIONS.get(normalizeText(location).trim()))
        .filter((location): location is string => Boolean(location)),
    ),
  );
}

export class AshbyCollector extends BaseJobCollector<AshbyJob> {
  readonly name = "ashby";
  readonly source = "ashby";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
  ) {
    super();
  }

  protected async fetchJobs(): Promise<AshbyJob[]> {
    this.logger.log("info", "ashby_jobs_fetching", "Fetching Ashby jobs", {
      company: "nubank",
    });

    const response = await this.http.request(NUBANK_BOARD_URL, {
      headers: { accept: "application/json" },
    });

    const data = (await response.json()) as AshbyJobBoardResponse;
    return (data.jobs ?? []).filter((job) => job.isListed !== false);
  }

  protected override logFilterResult(total: number, included: number): void {
    this.logger.log("info", "ashby_jobs_fetched", "Fetched Ashby jobs", {
      company: "nubank",
      total,
      included,
    });
  }

  protected override shouldInclude(job: AshbyJob): boolean {
    return shouldIncludeJob(job);
  }

  protected normalizeJob(job: AshbyJob): NormalizedJob {
    return {
      id: buildJobId(this.source, "nubank", job.id),
      source: this.source,
      company: "nubank",
      externalId: job.id,
      title: job.title ?? "Untitled",
      location: getAllowedLocations(job).join(", ") || null,
      country: job.address?.postalAddress?.addressCountry ?? null,
      postedDate: job.publishedAt ?? null,
      description: job.descriptionPlain ?? job.descriptionHtml ?? "",
      hotJob: false,
      trending: false,
      jobUrl: job.jobUrl ?? `https://jobs.ashbyhq.com/nubank/${job.id}`,
    };
  }
}

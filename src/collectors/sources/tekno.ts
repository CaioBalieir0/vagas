import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import { BaseJobCollector } from "../collector.js";
import type { HttpClient } from "../http-client.js";
import type { NextDataReader } from "../platforms/next-data.js";

const TEKNO_COMPANY = "Tekno";
const TEKNO_LISTING_URL = "https://oportunidades.mindsight.com.br/tekno";
const TEKNO_PUBLIC_BASE_URL = "https://oportunidades.mindsight.com.br";

export interface TeknoJob {
  id: string | number;
  name?: string | null;
  country?: string | null;
  state?: string | null;
  city?: string | null;
  work_model?: string | null;
  hire_model?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  publication_path_segment?: string | null;
}

interface TeknoJobsResponse {
  props?: {
    pageProps?: {
      publicJobPostings?: TeknoJob[];
    };
  };
}

function buildLocation(job: TeknoJob): string | null {
  const parts = [job.city, job.state].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function buildDescription(job: TeknoJob): string {
  return [
    job.work_model ? `Modelo: ${job.work_model}` : null,
    job.hire_model ? `Contratação: ${job.hire_model}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export class TeknoCollector extends BaseJobCollector<TeknoJob> {
  readonly name = "tekno";
  readonly source = "mindsight";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
    private readonly reader: NextDataReader,
  ) {
    super();
  }

  protected async fetchJobs(): Promise<TeknoJob[]> {
    this.logger.log("info", "tekno_jobs_fetching", "Fetching Tekno jobs", {
      company: TEKNO_COMPANY,
    });

    const response = await this.http.request(TEKNO_LISTING_URL, {
      headers: {
        accept: "text/html",
        "accept-language": "en",
      },
    });

    const data = this.reader.read<TeknoJobsResponse>(await response.text(), "Tekno");
    const jobs = data.props?.pageProps?.publicJobPostings ?? [];

    this.logger.log("info", "tekno_jobs_fetched", "Fetched Tekno jobs", {
      company: TEKNO_COMPANY,
      total: jobs.length,
    });

    return jobs;
  }

  protected normalizeJob(job: TeknoJob): NormalizedJob {
    const externalId = String(job.id);

    return {
      id: buildJobId(this.source, TEKNO_COMPANY, externalId),
      source: this.source,
      company: TEKNO_COMPANY,
      externalId,
      title: job.name ?? "Untitled",
      location: buildLocation(job),
      country: job.country ?? null,
      postedDate: job.created_at ?? job.updated_at ?? null,
      description: buildDescription(job),
      hotJob: false,
      trending: false,
      jobUrl: `${TEKNO_PUBLIC_BASE_URL}/tekno/${externalId}/`,
    };
  }
}

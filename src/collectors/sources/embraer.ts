import { setTimeout as delay } from "node:timers/promises";
import type { AppConfig } from "../../config.js";
import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import { BaseJobCollector } from "../collector.js";
import type { HttpClient } from "../http-client.js";

const EMBRAER_COMPANY = "embraer";
const EMBRAER_COMPANY_ID = "3LOuTjakpf9YrBW1iRb9";
const EMBRAER_SUBDOMAIN = "embraer.izirh.io";
const EMBRAER_CITY = "São José dos Campos";
const AFFIRMATIVE_FOR_PCD = "AFFIRMATIVE_FOR_PCD";

export interface EmbraerJob {
  id: string;
  name?: string | null;
  createdAt?: string | null;
  city?: string | null;
  workModel?: { name?: string | null } | null;
  typeContraction?: { name?: string | null } | null;
  pcdCategory?: string | null;
  benefits?: string[] | null;
}

interface EmbraerApiResponse {
  result?: {
    data?: EmbraerJob[];
    vacanciesNumber?: number;
  };
}

function isWantedJob(job: EmbraerJob): boolean {
  return job.city === EMBRAER_CITY && job.pcdCategory !== AFFIRMATIVE_FOR_PCD;
}

export class EmbraerCollector extends BaseJobCollector<EmbraerJob> {
  readonly name = "embraer";
  readonly source = "izirh";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
    private readonly config: AppConfig,
  ) {
    super();
  }

  private async fetchJobsPage(
    offset: number,
  ): Promise<{ jobs: EmbraerJob[]; total: number | null }> {
    const response = await this.http.request("https://izi-api.izirh.io/api/sertec-ms-candidates", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        command: "get_available_vacancies",
        payload: {
          companyId: EMBRAER_COMPANY_ID,
          offset,
          limit: this.config.embraerPageSize,
          orderBy: { name: "createdAt", order: "desc" },
          textSearch: "",
          cities: [EMBRAER_CITY],
          options: { filters: true },
          subdomain: EMBRAER_SUBDOMAIN,
        },
      }),
    }, "Embraer Izi RH");

    const data = (await response.json()) as EmbraerApiResponse;
    return {
      jobs: data.result?.data ?? [],
      total: data.result?.vacanciesNumber ?? null,
    };
  }

  protected async fetchJobs(): Promise<EmbraerJob[]> {
    const allJobs: EmbraerJob[] = [];
    let offset = 0;
    let total: number | null = null;

    while (true) {
      this.logger.log("info", "embraer_jobs_page_fetching", "Fetching Embraer jobs page", {
        offset,
      });
      const page = await this.fetchJobsPage(offset);

      if (total === null) {
        total = page.total;
        this.logger.log("info", "embraer_jobs_total_found", "Embraer jobs total found", {
          total: total ?? "unknown",
        });
      }

      allJobs.push(...page.jobs);
      this.logger.log("info", "embraer_jobs_page_fetched", "Fetched Embraer jobs page", {
        pageCount: page.jobs.length,
        accumulated: allJobs.length,
      });

      if (page.jobs.length === 0) break;
      if (total !== null && allJobs.length >= total) break;

      offset += this.config.embraerPageSize;
      await delay(this.config.embraerRequestDelay);
    }

    return allJobs;
  }

  protected override shouldInclude(job: EmbraerJob): boolean {
    return isWantedJob(job);
  }

  protected normalizeJob(job: EmbraerJob): NormalizedJob {
    const externalId = job.id;
    const details = [
      job.workModel?.name ? `Modelo: ${job.workModel.name}` : null,
      job.typeContraction?.name ? `Contrato: ${job.typeContraction.name}` : null,
      job.benefits?.length ? `Benefícios: ${job.benefits.join(", ")}` : null,
    ].filter(Boolean);

    return {
      id: buildJobId(this.source, EMBRAER_COMPANY, externalId),
      source: this.source,
      company: EMBRAER_COMPANY,
      externalId,
      title: job.name ?? "Untitled",
      location: job.city ?? null,
      country: "BR",
      postedDate: job.createdAt ?? null,
      description: details.join("\n"),
      hotJob: false,
      trending: false,
      jobUrl: `https://${EMBRAER_SUBDOMAIN}/jobs/${externalId}`,
    };
  }
}

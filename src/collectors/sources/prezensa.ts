import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import { BaseJobCollector } from "../collector.js";
import type { HttpClient } from "../http-client.js";
import { normalizeText } from "../filters.js";

const PREZENSA_COMPANY = "Prezensa";
const PREZENSA_API_URL = "https://prezensa.com/api/jobs";
const PREZENSA_PUBLIC_BASE_URL = "https://prezensa.com/vagas";
const PREZENSA_PAGE_SIZE = 30;

export interface PrezensaJob {
  id: string | number;
  idAzure?: string | number | null;
  title?: string | null;
  level?: string | null;
  locale?: string | null;
  contractType?: string | null;
  city?: string | null;
  state?: string | null;
  hardSkills?: string[] | null;
  softSkills?: string[] | null;
  differentials?: string[] | null;
  salary?: string | null;
  skills?: string[] | null;
}

interface PrezensaJobsResponse {
  ok?: boolean;
  data?: {
    total?: number;
    items?: PrezensaJob[];
  };
}

function shouldIncludeJob(job: PrezensaJob): boolean {
  const levelAndTitle = normalizeText(`${job.level ?? ""} ${job.title ?? ""}`);
  return !levelAndTitle.includes("senior") && !levelAndTitle.includes("lead") && !levelAndTitle.includes("lider");
}

function buildLocation(job: PrezensaJob): string | null {
  if (job.locale) {
    return job.locale;
  }

  const parts = [job.city, job.state].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function buildDescription(job: PrezensaJob): string {
  return [
    job.level ? `Nível: ${job.level}` : null,
    job.contractType ? `Contrato: ${job.contractType}` : null,
    job.salary ? `Salário: ${job.salary}` : null,
    job.skills?.length ? `Skills: ${job.skills.join(", ")}` : null,
    job.hardSkills?.length ? `Requisitos:\n${job.hardSkills.join("\n")}` : null,
    job.softSkills?.length ? `Soft skills:\n${job.softSkills.join("\n")}` : null,
    job.differentials?.length ? `Diferenciais:\n${job.differentials.join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export class PrezensaCollector extends BaseJobCollector<PrezensaJob> {
  readonly name = "prezensa";
  readonly source = "prezensa";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
  ) {
    super();
  }

  private async fetchJobsPage(page: number): Promise<{ total: number; jobs: PrezensaJob[] }> {
    const url = `${PREZENSA_API_URL}?page=${page}&limit=${PREZENSA_PAGE_SIZE}`;
    const response = await this.http.request(url, { headers: { accept: "application/json" } });

    const data = (await response.json()) as PrezensaJobsResponse;
    if (data.ok === false || !data.data) {
      throw new Error(`Invalid Prezensa jobs response - ${url}`);
    }

    return {
      total: data.data.total ?? 0,
      jobs: data.data.items ?? [],
    };
  }

  protected async fetchJobs(): Promise<PrezensaJob[]> {
    this.logger.log("info", "prezensa_jobs_fetching", "Fetching Prezensa jobs", {
      company: PREZENSA_COMPANY,
    });

    const allJobs: PrezensaJob[] = [];
    let total = Number.POSITIVE_INFINITY;

    for (let page = 1; allJobs.length < total; page += 1) {
      const result = await this.fetchJobsPage(page);
      total = result.total;

      if (result.jobs.length === 0) {
        break;
      }

      allJobs.push(...result.jobs);
      this.logger.log("info", "prezensa_jobs_page_fetched", "Fetched Prezensa jobs page", {
        page,
        pageCount: result.jobs.length,
        total,
      });
    }

    return allJobs;
  }

  protected override logFilterResult(total: number, included: number): void {
    this.logger.log("info", "prezensa_jobs_fetched", "Fetched Prezensa jobs", {
      company: PREZENSA_COMPANY,
      total,
      filtered: included,
    });
  }

  protected override shouldInclude(job: PrezensaJob): boolean {
    return shouldIncludeJob(job);
  }

  protected normalizeJob(job: PrezensaJob): NormalizedJob {
    const externalId = String(job.idAzure ?? job.id);

    return {
      id: buildJobId(this.source, PREZENSA_COMPANY, externalId),
      source: this.source,
      company: PREZENSA_COMPANY,
      externalId,
      title: job.title ?? "Untitled",
      location: buildLocation(job),
      country: "Brazil",
      postedDate: null,
      description: buildDescription(job),
      hotJob: false,
      trending: false,
      jobUrl: `${PREZENSA_PUBLIC_BASE_URL}/${externalId}`,
    };
  }
}

import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import type { Logger } from "../../infrastructure/logger.js";
import { BaseJobCollector } from "../collector.js";
import type { HttpClient } from "../http-client.js";
import type { NextDataReader } from "../platforms/next-data.js";
import { normalizeText } from "../filters.js";

type GupyCompany = "stefanini" | "topazbrasil";

interface GupyCompanyConfig {
  slug: GupyCompany;
}

interface GupyCompanyJob {
  company: GupyCompany;
  job: GupyJob;
}

const GUPY_COMPANIES: GupyCompanyConfig[] = [
  { slug: "stefanini" },
  { slug: "topazbrasil" },
];

export interface GupyJob {
  id: string | number;
  name?: string;
  title?: string;
  careerPageName?: string;
  careerPageUrl?: string;
  jobUrl?: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  publishedDate?: string | null;
  publicationDate?: string | null;
  description?: string | null;
  workplace?: {
    address?: {
      country?: string | null;
      stateShortName?: string | null;
      state?: string | null;
      city?: string | null;
    } | null;
    workplaceType?: string | null;
  } | null;
}

interface GupyNextData {
  props?: {
    pageProps?: {
      jobs?: GupyJob[];
    };
  };
}

function buildLocation(job: GupyJob): string | null {
  const address = job.workplace?.address;
  const city = job.city ?? address?.city;
  const state = job.state ?? address?.stateShortName ?? address?.state;
  const parts = [city, state].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function isRemoteJob(job: GupyJob): boolean {
  const workplaceType = normalizeText(job.workplace?.workplaceType);
  const location = normalizeText(buildLocation(job));
  const title = normalizeText(job.name ?? job.title);

  return (
    workplaceType.includes("remote") ||
    workplaceType.includes("remoto") ||
    location.includes("remote") ||
    location.includes("remoto") ||
    title.includes("remote") ||
    title.includes("remoto")
  );
}

function isSaoPauloJob(job: GupyJob): boolean {
  const city = normalizeText(job.city ?? job.workplace?.address?.city);
  const location = normalizeText(buildLocation(job));

  return city === "sao paulo" || location.includes("sao paulo");
}

function shouldIncludeCompanyJob(company: GupyCompany, job: GupyJob): boolean {
  if (company !== "topazbrasil") {
    return true;
  }

  return isRemoteJob(job) || isSaoPauloJob(job);
}

export class GupyCollector extends BaseJobCollector<GupyCompanyJob> {
  readonly name = "gupy";
  readonly source = "gupy";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
    private readonly reader: NextDataReader,
  ) {
    super();
  }

  private async fetchJobsPage(company: GupyCompany): Promise<GupyJob[]> {
    const url = `https://${company}.gupy.io/`;
    const response = await this.http.request(url, { headers: { accept: "application/json" } });

    const data = this.reader.read<GupyNextData>(await response.text(), "Gupy");
    return data.props?.pageProps?.jobs ?? [];
  }

  protected async fetchJobs(): Promise<GupyCompanyJob[]> {
    const allJobs: GupyCompanyJob[] = [];

    for (const company of GUPY_COMPANIES) {
      this.logger.log("info", "gupy_jobs_fetching", "Fetching Gupy jobs", {
        company: company.slug,
      });

      const jobs = await this.fetchJobsPage(company.slug);

      this.logger.log("info", "gupy_jobs_fetched", "Fetched Gupy jobs", {
        company: company.slug,
        total: jobs.length,
      });

      allJobs.push(
        ...jobs.map((job) => ({ company: company.slug, job })),
      );
    }

    return allJobs;
  }

  protected override shouldInclude({ company, job }: GupyCompanyJob): boolean {
    return shouldIncludeCompanyJob(company, job);
  }

  protected normalizeJob(companyJob: GupyCompanyJob): NormalizedJob {
    const { company, job } = companyJob;
    const externalId = String(job.id);

    return {
      id: buildJobId(this.source, company, externalId),
      source: this.source,
      company,
      externalId,
      title: job.name ?? job.title ?? "Untitled",
      location: buildLocation(job),
      country: job.country ?? job.workplace?.address?.country ?? null,
      postedDate: job.publishedDate ?? job.publicationDate ?? null,
      description: job.description ?? "",
      hotJob: false,
      trending: false,
      jobUrl:
        job.jobUrl ??
        `https://${company}.gupy.io/jobs/${externalId}?jobBoardSource=gupy_public_page`,
    };
  }
}

import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isWantedJob(job: EmbraerJob): boolean {
  return job.city === EMBRAER_CITY && job.pcdCategory !== AFFIRMATIVE_FOR_PCD;
}

async function fetchJobsPage(
  config: AppConfig,
  offset: number,
): Promise<{ jobs: EmbraerJob[]; total: number | null }> {
  const response = await fetch("https://izi-api.izirh.io/api/sertec-ms-candidates", {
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
        limit: config.embraerPageSize,
        orderBy: { name: "createdAt", order: "desc" },
        textSearch: "",
        cities: [EMBRAER_CITY],
        options: { filters: true },
        subdomain: EMBRAER_SUBDOMAIN,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - Embraer Izi RH`);
  }

  const data = (await response.json()) as EmbraerApiResponse;
  return {
    jobs: data.result?.data ?? [],
    total: data.result?.vacanciesNumber ?? null,
  };
}

export async function fetchAllJobs(config: AppConfig): Promise<EmbraerJob[]> {
  const allJobs: EmbraerJob[] = [];
  let offset = 0;
  let total: number | null = null;

  while (true) {
    log("info", "embraer_jobs_page_fetching", "Fetching Embraer jobs page", {
      offset,
    });
    const page = await fetchJobsPage(config, offset);

    if (total === null) {
      total = page.total;
      log("info", "embraer_jobs_total_found", "Embraer jobs total found", {
        total: total ?? "unknown",
      });
    }

    allJobs.push(...page.jobs);
    log("info", "embraer_jobs_page_fetched", "Fetched Embraer jobs page", {
      pageCount: page.jobs.length,
      accumulated: allJobs.length,
    });

    if (page.jobs.length === 0) break;
    if (total !== null && allJobs.length >= total) break;

    offset += config.embraerPageSize;
    await sleep(config.embraerRequestDelay);
  }

  return allJobs.filter(isWantedJob);
}

export function normalizeJob(job: EmbraerJob): NormalizedJob {
  const externalId = job.id;
  const details = [
    job.workModel?.name ? `Modelo: ${job.workModel.name}` : null,
    job.typeContraction?.name ? `Contrato: ${job.typeContraction.name}` : null,
    job.benefits?.length ? `Benefícios: ${job.benefits.join(", ")}` : null,
  ].filter(Boolean);

  return {
    id: buildJobId("izirh", EMBRAER_COMPANY, externalId),
    source: "izirh",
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

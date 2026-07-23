import type { AppConfig } from "./config.js";
import { buildJobId, type NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";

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

function normalizeText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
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

export function extractJobsFromHtml(html: string): GupyJob[] {
  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/,
  );

  if (!match) {
    throw new Error("Gupy page does not include __NEXT_DATA__ jobs payload");
  }

  const data = JSON.parse(match[1]) as GupyNextData;
  return data.props?.pageProps?.jobs ?? [];
}

async function fetchJobsPage(company: GupyCompany): Promise<GupyJob[]> {
  const url = `https://${company}.gupy.io/`;
  const response = await fetch(url, { headers: { accept: "application/json" } });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} - ${url}`);
  }

  return extractJobsFromHtml(await response.text());
}

export async function fetchAllJobs(
  _config: AppConfig,
): Promise<GupyCompanyJob[]> {
  const allJobs: GupyCompanyJob[] = [];

  for (const company of GUPY_COMPANIES) {
    log("info", "gupy_jobs_fetching", "Fetching Gupy jobs", {
      company: company.slug,
    });

    const jobs = await fetchJobsPage(company.slug);

    log("info", "gupy_jobs_fetched", "Fetched Gupy jobs", {
      company: company.slug,
      total: jobs.length,
    });

    allJobs.push(
      ...jobs
        .filter((job) => shouldIncludeCompanyJob(company.slug, job))
        .map((job) => ({ company: company.slug, job })),
    );
  }

  return allJobs;
}

export function normalizeJob(companyJob: GupyCompanyJob): NormalizedJob {
  const { company, job } = companyJob;
  const externalId = String(job.id);

  return {
    id: buildJobId("gupy", company, externalId),
    source: "gupy",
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

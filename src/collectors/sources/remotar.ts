import type { Logger } from "../../infrastructure/logger.js";
import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import { BaseJobCollector } from "../collector.js";
import { buildKeywordPattern, normalizeText } from "../filters.js";
import type { HttpClient } from "../http-client.js";

const REMOTAR_API_URL = "https://api.remotar.com.br/jobs";
const REMOTAR_JOB_URL = "https://remotar.com.br/job";
const REMOTAR_PAGE_SIZE = "100";

// Add or remove keywords as plain text. List spelling variants explicitly.
const DEVELOPMENT_KEYWORDS = [
  "Node", "Node.js", "NodeJS", "Node JS", "Node-JS",
  "NestJS", "Nest.js", "Nest JS", "Nest-JS",
  "ExpressJS", "Express.js", "Express JS", "Express-JS", "Fastify",
  "React", "Next.js", "NextJS", "Next JS", "Next-JS",
  "Vue", "Vue.js", "VueJS", "Vue JS", "Vue-JS",
  "Nuxt", "Nuxt.js", "NuxtJS", "Nuxt JS", "Nuxt-JS",
  "JavaScript", "TypeScript", "TanStack", "React Query", "Redux",
  "Python", "Django", "FastAPI", "Java", "Spring Boot",
  "Full Stack", "Full-Stack", "Fullstack",
  "Web3", "Web 3", "Web-3", "Web.3",
  "Blockchain", "Ethereum", "Solidity", "Smart Contract", "Smart Contracts", "Contratos inteligentes",
];

const SPECIALTY_KEYWORDS = [
  // QA
  "QA", "SDET", "Playwright", "Cypress", "Selenium", "Quality Assurance", "Test Automation",
  "Automação de testes", "Qualidade de software", "Teste automatizado", "Testes automatizados",
  // DevOps e infraestrutura
  "DevOps", "Dev Ops", "Dev-Ops", "SRE", "Site Reliability", "Platform Engineering",
  "Engenharia de plataforma", "Linux", "AWS", "Amazon Web Services", "Docker", "Kubernetes",
  "Terraform", "CI/CD", "Infraestrutura como código",
  "Administração de servidores", "Administrador de servidores", "Gestão de servidores",
  "Gerenciamento de servidores", "Sysadmin", "System Administrator", "Administrador de sistemas",
  // Dados
  "Postgres", "PostgreSQL", "Banco de dados", "Bancos de dados", "Database", "Databases",
  "Database Administrator", "DBA", "Engenharia de dados", "Engenheiro de dados",
  "Engenheira de dados", "Analista de dados", "Cientista de dados", "Arquiteto de dados",
  "Arquiteta de dados", "Data Engineer", "Data Analyst", "Data Scientist", "Data Engineering",
  "Data Science", "Data Analytics", "ETL", "dbt",
  // IA
  "Inteligência artificial", "Artificial Intelligence", "Machine Learning", "Generative AI",
  "IA generativa", "AI Agent", "AI Agents", "Agente de IA", "Agentes de IA",
  "LLM", "LLMs", "LangChain", "LangGraph",
];

const TITLE_KEYWORDS = [
  "Backend", "Back End", "Back-End", "Frontend", "Front End", "Front-End",
  "Platform Engineer", "AI Engineer", "ML Engineer",
  "Engenheiro de IA", "Engenheiro em IA", "Engenheira de IA", "Engenheira em IA",
  "Analista de IA", "Analista em IA", "Especialista de IA", "Especialista em IA",
];

const DEVELOPMENT_PATTERN = buildKeywordPattern(DEVELOPMENT_KEYWORDS);
const SPECIALTY_PATTERN = buildKeywordPattern([...DEVELOPMENT_KEYWORDS, ...SPECIALTY_KEYWORDS]);
const TITLE_PATTERN = buildKeywordPattern([...DEVELOPMENT_KEYWORDS, ...SPECIALTY_KEYWORDS, ...TITLE_KEYWORDS]);
const DEVELOPMENT_CATEGORIES = new Set(["programacao", "programacao mobile"]);
const SPECIALTY_CATEGORIES = new Set(["qa", "devops", "sysadmin", "data science / analytics"]);

interface RemotarJob {
  id: number | string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  company?: { name?: string | null } | null;
  companyDisplayName?: string | null;
  city?: string | null;
  state?: string | null;
  country?: { name?: string | null } | null;
  createdAt?: string | null;
  externalLink?: string | null;
  jobCategories?: { category?: { name?: string | null } | null }[] | null;
  jobRequirements?: { description?: string | null }[] | null;
}

interface RemotarResponse {
  data?: RemotarJob[];
  meta?: { current_page?: number; last_page?: number; total?: number };
}

function buildDescription(job: RemotarJob): string {
  return [job.description, ...(job.jobRequirements?.map((requirement) => requirement.description) ?? [])]
    .filter(Boolean)
    .join("\n\n");
}

export class RemotarCollector extends BaseJobCollector<RemotarJob> {
  readonly name = "remotar";
  readonly source = "remotar";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
  ) {
    super();
  }

  protected async fetchJobs(): Promise<RemotarJob[]> {
    const jobs = new Map<string, RemotarJob>();
    let lastPage = 1;
    let total = 0;

    for (let page = 1; page <= lastPage; page += 1) {
      const url = new URL(REMOTAR_API_URL);
      url.search = new URLSearchParams({
        active: "true",
        page: String(page),
        limit: REMOTAR_PAGE_SIZE,
      }).toString();

      const response = await this.http.request(url.toString(), {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
      const payload = (await response.json()) as RemotarResponse;
      const rows = payload?.data;
      const meta = payload?.meta;
      const reportedLastPage = meta?.last_page;
      const reportedTotal = meta?.total;

      if (
        !Array.isArray(rows) ||
        meta?.current_page !== page ||
        typeof reportedLastPage !== "number" ||
        !Number.isSafeInteger(reportedLastPage) ||
        typeof reportedTotal !== "number" ||
        !Number.isSafeInteger(reportedTotal) ||
        reportedTotal < 0 ||
        reportedLastPage < page ||
        (page > 1 && (reportedLastPage !== lastPage || reportedTotal !== total))
      ) {
        throw new Error(`Invalid Remotar pagination on page ${page}`);
      }

      lastPage = reportedLastPage;
      total = reportedTotal;

      const previousCount = jobs.size;
      for (const job of rows) {
        if (
          !job ||
          (typeof job.id !== "number" && typeof job.id !== "string") ||
          !String(job.id).trim() ||
          typeof job.title !== "string" ||
          !job.title.trim()
        ) {
          throw new Error(`Invalid Remotar job on page ${page}`);
        }
        jobs.set(String(job.id), job);
      }
      if (total > 0 && jobs.size === previousCount) {
        throw new Error(`No new Remotar jobs on page ${page} of ${lastPage}`);
      }
    }

    // A partial snapshot would cause the runner to remove unseen jobs.
    if (jobs.size !== total) {
      throw new Error(`Incomplete Remotar listing: received ${jobs.size} of ${total} jobs`);
    }

    return [...jobs.values()];
  }

  protected override shouldInclude(job: RemotarJob): boolean {
    const state = normalizeText(job.state).trim();
    const city = normalizeText(job.city).trim();
    if (state ? state !== "sp" && state !== "sao paulo" : city !== "sao paulo") {
      return false;
    }

    const title = normalizeText(job.title);
    if (TITLE_PATTERN.test(title)) {
      return true;
    }

    const categories = job.jobCategories?.map(({ category }) => normalizeText(category?.name).trim()) ?? [];
    const isSpecialty = categories.some((category) => SPECIALTY_CATEGORIES.has(category));
    if (!isSpecialty && !categories.some((category) => DEVELOPMENT_CATEGORIES.has(category))) {
      return false;
    }

    const text = normalizeText([job.subtitle, buildDescription(job)].join(" ").replace(/<[^>]+>|&nbsp;|&#160;/gi, " "));
    const pattern = isSpecialty ? SPECIALTY_PATTERN : DEVELOPMENT_PATTERN;
    return pattern.test(text);
  }

  protected override logFilterResult(total: number, included: number): void {
    this.logger.log("info", "remotar_jobs_fetched", "Fetched Remotar jobs", { total, included });
  }

  protected normalizeJob(job: RemotarJob): NormalizedJob {
    const externalId = String(job.id);
    const company = job.company?.name?.trim() || job.companyDisplayName?.trim() || "Remotar";
    const location = [job.city?.trim(), job.state?.trim()].filter(Boolean).join(", ");

    return {
      id: buildJobId(this.source, company, externalId),
      source: this.source,
      company,
      externalId,
      title: job.title.trim(),
      location: location || null,
      country: job.country?.name?.trim() || null,
      postedDate: job.createdAt || null,
      description: buildDescription(job),
      hotJob: false,
      trending: false,
      jobUrl: job.externalLink?.trim() || `${REMOTAR_JOB_URL}/${externalId}`,
    };
  }
}

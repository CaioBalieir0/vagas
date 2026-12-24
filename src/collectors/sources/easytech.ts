import type { Logger } from "../../infrastructure/logger.js";
import { buildJobId, type NormalizedJob } from "../../jobs/job.js";
import { BaseJobCollector } from "../collector.js";
import type { HttpClient } from "../http-client.js";

const EASYTECH_ORIGIN = "https://easytechpodcast.com.br";
const EASYTECH_LEVELS = new Set(["Júnior", "Pleno", "Não informado"]);

interface EasyTechJob {
  id: string;
  slug?: string;
  titulo: string;
  empresa?: string;
  local?: string;
  publicadaEm?: string;
  textoOriginal?: string;
  niveis: string[];
  uf: string[];
}

interface EasyTechFeed {
  total: number;
  vagas: EasyTechJob[];
}

export class EasyTechCollector extends BaseJobCollector<EasyTechJob> {
  readonly name = "easytech";
  readonly source = "easytech";

  constructor(
    private readonly http: HttpClient,
    private readonly logger: Logger,
  ) {
    super();
  }

  protected async fetchJobs(): Promise<EasyTechJob[]> {
    const response = await this.http.request(`${EASYTECH_ORIGIN}/data/vagas.json`, {
      headers: { accept: "application/json" },
    });
    const feed = (await response.json()) as EasyTechFeed | null;
    if (!Array.isArray(feed?.vagas) || feed.vagas.length !== feed.total) {
      throw new Error("Invalid EasyTech jobs feed");
    }

    return feed.vagas;
  }

  protected override shouldInclude(job: EasyTechJob): boolean {
    return job.uf.includes("SP") && job.niveis.some((level) => EASYTECH_LEVELS.has(level));
  }

  protected override logFilterResult(total: number, included: number): void {
    this.logger.log("info", "easytech_jobs_fetched", "Fetched EasyTech jobs", { total, included });
  }

  protected normalizeJob(job: EasyTechJob): NormalizedJob {
    const company = job.empresa || "Empresa não informada";
    const externalId = job.id;

    return {
      id: buildJobId(this.source, "EasyTech", externalId),
      source: this.source,
      company,
      externalId,
      title: job.titulo,
      location: job.local || null,
      country: "Brazil",
      postedDate: job.publicadaEm || null,
      description: job.textoOriginal ?? "",
      hotJob: false,
      trending: false,
      jobUrl: `${EASYTECH_ORIGIN}/vagas/${encodeURIComponent(externalId)}/${encodeURIComponent(job.slug || "vaga")}`,
    };
  }
}

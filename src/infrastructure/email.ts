import { Resend } from "resend";
import type { AppConfig } from "../config.js";
import type { Logger } from "./logger.js";
import type { NormalizedJob } from "../jobs/job.js";

function formatJob(job: NormalizedJob): string {
  if (job.source === "jnj") {
    return [`Titulo: ${job.title}`, `Link: ${job.jobUrl}`].join("\n");
  }

  return [
    `Origem: ${job.company} (${job.source})`,
    `Titulo: ${job.title}`,
    `Local: ${job.location ?? "N/A"}`,
    `Data: ${job.postedDate ?? "N/A"}`,
    `Link: ${job.jobUrl}`,
  ].join("\n");
}

function formatCompanyHeader(company: string): string {
  return `=== ${company.toUpperCase()} ===`;
}

function formatJobsByCompany(jobs: NormalizedJob[]): string {
  const jobsByCompany = new Map<string, NormalizedJob[]>();

  for (const job of jobs) {
    const companyJobs = jobsByCompany.get(job.company) ?? [];
    companyJobs.push(job);
    jobsByCompany.set(job.company, companyJobs);
  }

  return Array.from(jobsByCompany.entries())
    .map(([company, companyJobs]) =>
      [formatCompanyHeader(company), "", companyJobs.map(formatJob).join("\n\n---\n\n")].join("\n"),
    )
    .join("\n\n");
}

function formatFailedSources(failedSources: string[]): string {
  return ["Problemas na coleta:", failedSources.join(", ")].join("\n");
}

function buildNewJobsEmailSubject(
  jobs: NormalizedJob[],
  failedSources: string[] = [],
): string {
  const counts = new Map<string, number>();

  for (const job of jobs) {
    counts.set(job.company, (counts.get(job.company) ?? 0) + 1);
  }

  const summary = Array.from(counts.entries())
    .map(([company, count]) => `${count} ${company}`)
    .join(", ");

  if (jobs.length === 0) {
    return `Falha ao consultar vagas: ${failedSources.join(", ")}`;
  }

  if (failedSources.length > 0) {
    return `Novas vagas encontradas: ${summary}; falhas: ${failedSources.join(", ")}`;
  }

  return `Novas vagas encontradas: ${summary}`;
}

export class JobEmailNotifier {
  constructor(private readonly config: AppConfig, private readonly logger: Logger) {}

  async sendNewJobsEmail(
    jobs: NormalizedJob[],
    failedSources: string[] = [],
  ): Promise<void> {
    const config = this.config;
    if (jobs.length === 0 && failedSources.length === 0) return;

    if (!config.resendApiKey || !config.emailFrom) {
      this.logger.log("info", "email_skipped", "Email skipped", { reason: "missing_resend_configuration" });
      return;
    }

    const resend = new Resend(config.resendApiKey);
    const subject = buildNewJobsEmailSubject(jobs, failedSources);
    const textSections: string[] = [];

    if (jobs.length > 0) {
      textSections.push(`Foram encontradas ${jobs.length} vaga(s) nova(s).`, "", formatJobsByCompany(jobs));
    }

    if (failedSources.length > 0) {
      if (textSections.length > 0) {
        textSections.push("");
      }

      textSections.push(formatFailedSources(failedSources));
    }

    const text = textSections.join("\n");

    const { error } = await resend.emails.send({
      from: config.emailFrom,
      to: config.emailTo,
      subject,
      text,
    });

    if (error) {
      throw new Error(error.message);
    }

    this.logger.log("info", "email_sent", "Email sent", {
      to: config.emailTo,
      jobs: jobs.length,
      failedSources: failedSources.length,
    });
  }
}

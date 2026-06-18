import { Resend } from "resend";
import type { AppConfig } from "./config.js";
import type { NormalizedJob } from "./oracle.js";

function formatJob(job: NormalizedJob): string {
  return [
    `Titulo: ${job.title}`,
    `Local: ${job.location ?? "N/A"}`,
    `Data: ${job.postedDate ?? "N/A"}`,
    `Link: ${job.jobUrl}`,
  ].join("\n");
}

export async function sendNewJobsEmail(
  config: AppConfig,
  jobs: NormalizedJob[],
): Promise<void> {
  if (jobs.length === 0) return;

  if (!config.resendApiKey || !config.emailFrom) {
    console.log("Email skipped: RESEND_API_KEY or EMAIL_FROM is not configured");
    return;
  }

  const resend = new Resend(config.resendApiKey);
  const subject = `Novas vagas encontradas: ${jobs.length}`;
  const text = [
    `Foram encontradas ${jobs.length} vaga(s) nova(s).`,
    "",
    jobs.map(formatJob).join("\n\n---\n\n"),
  ].join("\n");

  const { error } = await resend.emails.send({
    from: config.emailFrom,
    to: config.emailTo,
    subject,
    text,
  });

  if (error) {
    throw new Error(error.message);
  }

  console.log(`Email sent to ${config.emailTo} jobs=${jobs.length}`);
}

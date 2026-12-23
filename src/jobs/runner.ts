import type { JobCollector } from "../collectors/collector.js";
import type { JobRepository } from "../infrastructure/database.js";
import type { JobEmailNotifier } from "../infrastructure/email.js";
import type { Logger } from "../infrastructure/logger.js";
import type { Metrics } from "../infrastructure/metrics.js";
import type { JobSource, NormalizedJob } from "./job.js";

export type RunSource = "scheduled" | "manual";

export interface LastRunState {
  status: "idle" | "running" | "success" | "error";
  source: RunSource | null;
  startedAt: string | null;
  finishedAt: string | null;
  fetched: number;
  saved: number;
  error: string | null;
}

export type RunResult =
  | { status: "already_running"; state: LastRunState }
  | { status: "success"; fetched: number; saved: number; state: LastRunState }
  | { status: "error"; error: string; state: LastRunState };

export class ScrapeRunner {
  private emptyRuns = 0;
  private state: LastRunState = {
    status: "idle",
    source: null,
    startedAt: null,
    finishedAt: null,
    fetched: 0,
    saved: 0,
    error: null,
  };

  constructor(
    private readonly collectors: readonly JobCollector[],
    private readonly repository: JobRepository,
    private readonly notifier: JobEmailNotifier,
    private readonly logger: Logger,
    private readonly metrics: Metrics,
    private readonly keyword: string,
  ) {}

  getState(): LastRunState {
    return this.state;
  }

  async run(source: RunSource): Promise<RunResult> {
    if (this.state.status === "running") {
      return { status: "already_running", state: this.state };
    }

    this.state = {
      status: "running",
      source,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      fetched: 0,
      saved: 0,
      error: null,
    };

    try {
      this.logger.log("info", "scrape_run_started", "Scrape run started", { source });
      const result = await this.collectJobs();
      this.metrics.jobsFoundTotal.inc({ keyword: this.keyword }, result.fetched);
      this.metrics.jobsNewTotal.inc({ keyword: this.keyword }, result.saved);
      this.metrics.lastRunTimestamp.set(Math.floor(Date.now() / 1000));
      this.emptyRuns = result.saved === 0 ? this.emptyRuns + 1 : 0;
      this.metrics.setConsecutiveEmptyRuns(this.emptyRuns);
      this.logger.log("info", "scrape_run_finished", "Scrape run finished", { source, ...result });

      this.state = {
        ...this.state,
        ...result,
        status: "success",
        finishedAt: new Date().toISOString(),
      };
      return { status: "success", ...result, state: this.state };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.state = {
        ...this.state,
        status: "error",
        finishedAt: new Date().toISOString(),
        error: message,
      };
      return { status: "error", error: message, state: this.state };
    }
  }

  private async collectJobs(): Promise<{ fetched: number; saved: number }> {
    await this.repository.ensureSchema();
    const jobs: NormalizedJob[] = [];
    const syncedSources: JobSource[] = [];
    const failedSources: string[] = [];

    for (const collector of this.collectors) {
      try {
        const collected = await collector.collect();
        jobs.push(...collected);
        syncedSources.push(collector.source);
      } catch (error) {
        this.logger.log("error", `${collector.name}_jobs_failed`, `Failed to fetch ${collector.name} jobs`, {
          source: collector.source,
          error: error instanceof Error ? error.message : String(error),
        });
        failedSources.push(collector.name);
      }
    }

    const newJobs = await this.repository.syncJobs(jobs, syncedSources);
    if (newJobs.length > 0 || failedSources.length > 0) {
      try {
        await this.notifier.sendNewJobsEmail(newJobs, failedSources);
      } catch (error) {
        this.logger.log("error", "email_notification_failed", "Email notification failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { fetched: jobs.length, saved: newJobs.length };
  }
}

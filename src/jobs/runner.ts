import type { JobCollector } from "../collectors/collector.js";
import type { JobRepository } from "../infrastructure/database.js";
import type { JobEmailNotifier } from "../infrastructure/email.js";
import type { Logger } from "../infrastructure/logger.js";
import type { Metrics } from "../infrastructure/metrics.js";
import type { JobSource, NormalizedJob, SourceSyncStates } from "./job.js";

export type RunSource = "scheduled" | "manual";

export interface LastRunState {
  status: "idle" | "running" | "success" | "partial" | "error";
  source: RunSource | null;
  startedAt: string | null;
  finishedAt: string | null;
  fetched: number;
  saved: number;
  error: string | null;
  sources: SourceSyncStates;
}

export type RunResult =
  | { status: "already_running"; state: LastRunState }
  | { status: "success" | "partial"; fetched: number; saved: number; state: LastRunState }
  | { status: "error"; error: string; state: LastRunState };

export class ScrapeRunner {
  private emptyRuns = 0;
  private state: LastRunState;

  constructor(
    private readonly collectors: readonly JobCollector[],
    private readonly repository: JobRepository,
    private readonly notifier: JobEmailNotifier,
    private readonly logger: Logger,
    private readonly metrics: Metrics,
    private readonly keyword: string,
    sources: SourceSyncStates,
  ) {
    this.state = {
      status: "idle",
      source: null,
      startedAt: null,
      finishedAt: null,
      fetched: 0,
      saved: 0,
      error: null,
      sources,
    };
  }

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
      sources: this.state.sources,
    };

    const issues: string[] = [];
    try {
      this.logger.log("info", "scrape_run_started", "Scrape run started", { source });
      const { fetched, newJobs, sources } = await this.collectJobs(issues);
      const saved = newJobs.length;
      const status = issues.length > 0 ? "partial" : "success";
      this.metrics.jobsFoundTotal.inc({ keyword: this.keyword }, fetched);
      this.metrics.jobsNewTotal.inc({ keyword: this.keyword }, saved);
      this.metrics.lastRunTimestamp.set(Math.floor(Date.now() / 1000));
      this.emptyRuns = saved === 0 ? this.emptyRuns + 1 : 0;
      this.metrics.setConsecutiveEmptyRuns(this.emptyRuns);
      await this.notify(newJobs, issues);
      this.logger.log("info", "scrape_run_finished", "Scrape run finished", { source, status, fetched, saved });

      this.state = {
        ...this.state,
        fetched,
        saved,
        sources,
        status,
        finishedAt: new Date().toISOString(),
      };
      return { status, fetched, saved, state: this.state };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.log("error", "scrape_run_failed", "Scrape run failed", { source, error: message });
      await this.notify([], [...issues, "execução da coleta"]);
      this.state = {
        ...this.state,
        status: "error",
        finishedAt: new Date().toISOString(),
        error: message,
      };
      return { status: "error", error: message, state: this.state };
    }
  }

  private async collectJobs(issues: string[]): Promise<{
    fetched: number;
    newJobs: NormalizedJob[];
    sources: SourceSyncStates;
  }> {
    await this.repository.ensureSchema();
    const jobs: NormalizedJob[] = [];
    const syncedSources: JobSource[] = [];
    const detailedJobIds: string[] = [];
    const sources: SourceSyncStates = {};

    for (const collector of this.collectors) {
      const { name, source } = collector;
      const lastSuccessAt = this.state.sources[source]?.lastSuccessAt ?? null;
      try {
        const collected = await collector.collect();
        const warning = Array.isArray(collected) ? null : collected.warning;
        if (Array.isArray(collected)) {
          jobs.push(...collected);
        } else {
          jobs.push(...collected.jobs);
          detailedJobIds.push(...collected.detailedJobIds);
        }
        syncedSources.push(source);

        if (warning) {
          this.logger.log("warn", `${name}_jobs_partial`, `Partially collected ${name} jobs`, {
            source,
            error: warning,
          });
          issues.push(`${name} (coleta parcial)`);
          sources[source] = { status: "partial", lastSuccessAt, error: warning };
        } else {
          sources[source] = { status: "success", lastSuccessAt: new Date().toISOString(), error: null };
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.log("error", `${name}_jobs_failed`, `Failed to fetch ${name} jobs`, { source, error: message });
        issues.push(name);
        sources[source] = { status: "error", lastSuccessAt, error: message };
      }
    }

    const newJobs = await this.repository.syncJobs(jobs, syncedSources, sources, detailedJobIds);
    return { fetched: jobs.length, newJobs, sources };
  }

  private async notify(newJobs: NormalizedJob[], issues: string[]): Promise<void> {
    if (newJobs.length === 0 && issues.length === 0) return;

    try {
      await this.notifier.sendNewJobsEmail(newJobs, issues);
    } catch (error) {
      this.logger.log("error", "email_notification_failed", "Email notification failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

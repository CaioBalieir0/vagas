import type { Pool } from "pg";
import type { AppConfig } from "./config.js";
import { ensureSchema, saveNewJobs } from "./database.js";
import { sendNewJobsEmail } from "./email.js";
import { log } from "./logger.js";
import {
  jobsFoundTotal,
  jobsNewTotal,
  lastRunTimestamp,
  setConsecutiveEmptyRuns,
} from "./metrics.js";
import { fetchAllJobs, normalizeJob } from "./oracle.js";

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

export function createInitialRunState(): LastRunState {
  return {
    status: "idle",
    source: null,
    startedAt: null,
    finishedAt: null,
    fetched: 0,
    saved: 0,
    error: null,
  };
}

export function createRunCoordinator(
  execute: (source: RunSource) => Promise<{ fetched: number; saved: number }>,
) {
  let running = false;
  let state = createInitialRunState();

  return {
    getState() {
      return state;
    },

    async run(source: RunSource): Promise<RunResult> {
      if (running) {
        return { status: "already_running", state };
      }

      running = true;
      state = {
        status: "running",
        source,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        fetched: 0,
        saved: 0,
        error: null,
      };

      try {
        const result = await execute(source);
        state = {
          ...state,
          status: "success",
          finishedAt: new Date().toISOString(),
          fetched: result.fetched,
          saved: result.saved,
          error: null,
        };

        return {
          status: "success",
          fetched: result.fetched,
          saved: result.saved,
          state,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        state = {
          ...state,
          status: "error",
          finishedAt: new Date().toISOString(),
          error: message,
        };

        return { status: "error", error: message, state };
      } finally {
        running = false;
      }
    },
  };
}

export function createScrapeRunner(config: AppConfig, pool: Pool) {
  let emptyRuns = 0;

  return createRunCoordinator(async (source) => {
    log("info", "scrape_run_started", { source });
    await ensureSchema(pool);

    const oracleJobs = await fetchAllJobs(config);
    const jobs = oracleJobs.map(normalizeJob);
    const newJobs = await saveNewJobs(pool, jobs);
    const keyword = config.oracleKeyword ?? "all";

    jobsFoundTotal.inc({ keyword }, jobs.length);
    jobsNewTotal.inc({ keyword }, newJobs.length);
    lastRunTimestamp.set(Math.floor(Date.now() / 1000));

    emptyRuns = newJobs.length === 0 ? emptyRuns + 1 : 0;
    setConsecutiveEmptyRuns(emptyRuns);

    if (newJobs.length > 0) {
      try {
        await sendNewJobsEmail(config, newJobs);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log("error", "email_notification_failed", { error: message });
      }
    }

    log("info", "scrape_run_finished", {
      source,
      fetched: jobs.length,
      saved: newJobs.length,
    });
    return { fetched: jobs.length, saved: newJobs.length };
  });
}

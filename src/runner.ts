import type { Pool } from "pg";
import type { AppConfig } from "./config.js";
import {
  ensureSchema as ensureDatabaseSchema,
  syncJobs as syncJobsToDatabase,
} from "./database.js";
import { sendNewJobsEmail as sendNewJobsEmailNotification } from "./email.js";
import {
  fetchAllJobs as fetchAllOracleJobs,
  normalizeJob as normalizeOracleJob,
} from "./oracle.js";
import {
  fetchAllJobs as fetchAllGupyJobs,
  normalizeJob as normalizeGupyJob,
} from "./gupy.js";
import {
  fetchAllJobs as fetchAllEmbraerJobs,
  normalizeJob as normalizeEmbraerJob,
} from "./embraer.js";
import {
  fetchAllJobs as fetchAllTeknoJobs,
  normalizeJob as normalizeTeknoJob,
} from "./tekno.js";
import {
  fetchAllJobs as fetchAllLiebherrJobs,
  normalizeJob as normalizeLiebherrJob,
} from "./liebherr.js";
import {
  fetchAllJobs as fetchAllAshbyJobs,
  normalizeJob as normalizeAshbyJob,
} from "./ashby.js";
import {
  fetchAllJobs as fetchAllWorkdayJobs,
  normalizeJob as normalizeWorkdayJob,
} from "./workday.js";
import {
  fetchAllJobs as fetchAllJnjJobs,
  normalizeJob as normalizeJnjJob,
} from "./jnj.js";
import {
  fetchAllJobs as fetchAllDanfossJobs,
  normalizeJob as normalizeDanfossJob,
} from "./danfoss.js";
import {
  fetchAllJobs as fetchAllPrezensaJobs,
  normalizeJob as normalizePrezensaJob,
} from "./prezensa.js";
import type { JobSource, NormalizedJob } from "./jobs.js";
import { log } from "./logger.js";
import {
  jobsFoundTotal,
  jobsNewTotal,
  lastRunTimestamp,
  setConsecutiveEmptyRuns,
} from "./metrics.js";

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

export interface ScrapeDependencies {
  ensureSchema: (pool: Pool) => Promise<void>;
  fetchOracleJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchGupyJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchEmbraerJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchTeknoJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchLiebherrJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchAshbyJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchWorkdayJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchJnjJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchDanfossJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  fetchPrezensaJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
  syncJobs: (
    pool: Pool,
    jobs: NormalizedJob[],
    syncedSources: JobSource[],
  ) => Promise<NormalizedJob[]>;
  sendNewJobsEmail: (
    config: AppConfig,
    jobs: NormalizedJob[],
    failedSources: string[],
  ) => Promise<void>;
}

interface SourceFetch {
  name: string;
  source: JobSource;
  fetchJobs: (config: AppConfig) => Promise<NormalizedJob[]>;
}

const defaultScrapeDependencies: ScrapeDependencies = {
  ensureSchema: ensureDatabaseSchema,
  fetchOracleJobs: async (config) => {
    const oracleJobs = await fetchAllOracleJobs(config);
    return oracleJobs.map(normalizeOracleJob);
  },
  fetchGupyJobs: async (config) => {
    const gupyJobs = await fetchAllGupyJobs(config);
    return gupyJobs.map(normalizeGupyJob);
  },
  fetchEmbraerJobs: async (config) => {
    const embraerJobs = await fetchAllEmbraerJobs(config);
    return embraerJobs.map(normalizeEmbraerJob);
  },
  fetchTeknoJobs: async (config) => {
    const teknoJobs = await fetchAllTeknoJobs(config);
    return teknoJobs.map(normalizeTeknoJob);
  },
  fetchLiebherrJobs: async (config) => {
    const liebherrJobs = await fetchAllLiebherrJobs(config);
    return liebherrJobs.map(normalizeLiebherrJob);
  },
  fetchAshbyJobs: async (config) => {
    const ashbyJobs = await fetchAllAshbyJobs(config);
    return ashbyJobs.map(normalizeAshbyJob);
  },
  fetchWorkdayJobs: async (config) => {
    const workdayJobs = await fetchAllWorkdayJobs(config);
    return workdayJobs.map(normalizeWorkdayJob);
  },
  fetchJnjJobs: async (config) => {
    const jnjJobs = await fetchAllJnjJobs(config);
    return jnjJobs.map(normalizeJnjJob);
  },
  fetchDanfossJobs: async (config) => {
    const danfossJobs = await fetchAllDanfossJobs(config);
    return danfossJobs.map(normalizeDanfossJob);
  },
  fetchPrezensaJobs: async (config) => {
    const prezensaJobs = await fetchAllPrezensaJobs(config);
    return prezensaJobs.map(normalizePrezensaJob);
  },
  syncJobs: syncJobsToDatabase,
  sendNewJobsEmail: sendNewJobsEmailNotification,
};

async function fetchSourceJobs(
  config: AppConfig,
  sourceFetch: SourceFetch,
): Promise<{ jobs: NormalizedJob[]; syncedSource: JobSource | null; failedSource: string | null }> {
  try {
    return {
      jobs: await sourceFetch.fetchJobs(config),
      syncedSource: sourceFetch.source,
      failedSource: null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log("error", `${sourceFetch.name}_jobs_failed`, `Failed to fetch ${sourceFetch.name} jobs`, {
      source: sourceFetch.source,
      error: message,
    });

    return { jobs: [], syncedSource: null, failedSource: sourceFetch.name };
  }
}

export async function runScrape(
  config: AppConfig,
  pool: Pool,
  dependencies: ScrapeDependencies = defaultScrapeDependencies,
): Promise<{ fetched: number; saved: number }> {
  await dependencies.ensureSchema(pool);

  const sourceFetches: SourceFetch[] = [
    { name: "oracle", source: "oracle", fetchJobs: dependencies.fetchOracleJobs },
    { name: "gupy", source: "gupy", fetchJobs: dependencies.fetchGupyJobs },
    { name: "embraer", source: "izirh", fetchJobs: dependencies.fetchEmbraerJobs },
    { name: "tekno", source: "mindsight", fetchJobs: dependencies.fetchTeknoJobs },
    { name: "liebherr", source: "liebherr", fetchJobs: dependencies.fetchLiebherrJobs },
    { name: "ashby", source: "ashby", fetchJobs: dependencies.fetchAshbyJobs },
    { name: "workday", source: "workday", fetchJobs: dependencies.fetchWorkdayJobs },
    { name: "jnj", source: "jnj", fetchJobs: dependencies.fetchJnjJobs },
    { name: "danfoss", source: "danfoss", fetchJobs: dependencies.fetchDanfossJobs },
    { name: "prezensa", source: "prezensa", fetchJobs: dependencies.fetchPrezensaJobs },
  ];

  const jobs: NormalizedJob[] = [];
  const syncedSources: JobSource[] = [];
  const failedSources: string[] = [];

  for (const sourceFetch of sourceFetches) {
    const result = await fetchSourceJobs(config, sourceFetch);
    jobs.push(...result.jobs);

    if (result.syncedSource) {
      syncedSources.push(result.syncedSource);
    }

    if (result.failedSource) {
      failedSources.push(result.failedSource);
    }
  }

  const newJobs = await dependencies.syncJobs(pool, jobs, syncedSources);

  if (newJobs.length > 0 || failedSources.length > 0) {
    try {
      await dependencies.sendNewJobsEmail(config, newJobs, failedSources);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log("error", "email_notification_failed", "Email notification failed", {
        error: message,
      });
    }
  }

  return { fetched: jobs.length, saved: newJobs.length };
}

export function createScrapeRunner(config: AppConfig, pool: Pool) {
  let emptyRuns = 0;

  return createRunCoordinator(async (source) => {
    log("info", "scrape_run_started", "Scrape run started", { source });
    const result = await runScrape(config, pool);
    const keyword = config.oracleKeyword ?? "all";

    jobsFoundTotal.inc({ keyword }, result.fetched);
    jobsNewTotal.inc({ keyword }, result.saved);
    lastRunTimestamp.set(Math.floor(Date.now() / 1000));

    emptyRuns = result.saved === 0 ? emptyRuns + 1 : 0;
    setConsecutiveEmptyRuns(emptyRuns);

    log("info", "scrape_run_finished", "Scrape run finished", {
      source,
      fetched: result.fetched,
      saved: result.saved,
    });
    return result;
  });
}

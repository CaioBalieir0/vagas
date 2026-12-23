import { Hono } from "hono";
import type { JobRepository } from "../infrastructure/database.js";
import type { ScrapeRunner } from "../jobs/runner.js";

export class JobsApi {
  readonly app = new Hono();

  constructor(repository: JobRepository, runner: ScrapeRunner) {
    this.app.get("/health", async (context) => {
      let database = "up";
      try {
        await repository.checkDatabase();
      } catch {
        database = "down";
      }

      return context.json({
        status: database === "up" ? "ok" : "degraded",
        database,
        lastRun: runner.getState(),
      });
    });

    this.app.get("/jobs", async (context) => {
      await repository.ensureSchema();
      return context.json({ jobs: await repository.listJobs() });
    });

    this.app.post("/run", async (context) => {
      const result = await runner.run("manual");
      if (result.status === "already_running") {
        return context.json(result, 409);
      }
      if (result.status === "error") {
        return context.json(result, 500);
      }
      return context.json(result);
    });
  }
}

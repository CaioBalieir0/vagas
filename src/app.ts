import { Hono } from "hono";
import type { Pool } from "pg";
import { checkDatabase, ensureSchema, listJobs } from "./database.js";
import type { createScrapeRunner } from "./runner.js";

type Runner = ReturnType<typeof createScrapeRunner>;

export function createApp(pool: Pool, runner: Runner) {
  const app = new Hono();

  app.get("/health", async (context) => {
    let database = "up";

    try {
      await checkDatabase(pool);
    } catch {
      database = "down";
    }

    return context.json({
      status: database === "up" ? "ok" : "degraded",
      database,
      lastRun: runner.getState(),
    });
  });

  app.get("/jobs", async (context) => {
    await ensureSchema(pool);
    const jobs = await listJobs(pool);
    return context.json({ jobs });
  });

  app.post("/run", async (context) => {
    const result = await runner.run("manual");

    if (result.status === "already_running") {
      return context.json(result, 409);
    }

    if (result.status === "error") {
      return context.json(result, 500);
    }

    return context.json(result);
  });

  return app;
}

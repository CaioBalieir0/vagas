import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { ensureSchema } from "./database.js";
import { log } from "./logger.js";
import { startMetricsServer } from "./metrics.js";
import { createScrapeRunner } from "./runner.js";
import { startScheduler } from "./scheduler.js";

async function main() {
  const config = loadConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });

  await ensureSchema(pool);

  const runner = createScrapeRunner(config, pool);
  const app = createApp(pool, runner);
  const metricsServer = startMetricsServer(config.metricsPort);
  const scheduler = startScheduler({ timezone: config.timezone, run: runner.run });

  const server = serve({ fetch: app.fetch, port: config.port }, () => {
    log("info", "api_listening", `API listening on port ${config.port}`, {
      port: config.port,
    });
    log("info", "metrics_listening", `Metrics listening on port ${config.metricsPort}`, {
      port: config.metricsPort,
      path: "/metrics",
    });
  });

  async function shutdown(signal: string) {
    log("info", "shutdown_requested", `Shutdown requested by ${signal}`, { signal });
    scheduler.stop();
    metricsServer.close();
    server.close();
    await pool.end();
    process.exit(0);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  log("error", "api_startup_failed", "API startup failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});

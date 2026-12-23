import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { JobsApi } from "./api/app.js";
import { createJobCollectors } from "./collectors/registry.js";
import { ConfigLoader } from "./config.js";
import { JobRepository } from "./infrastructure/database.js";
import { JobEmailNotifier } from "./infrastructure/email.js";
import { Logger } from "./infrastructure/logger.js";
import { Metrics } from "./infrastructure/metrics.js";
import { ScrapeRunner } from "./jobs/runner.js";
import { JobScheduler } from "./jobs/scheduler.js";

class Application {
  constructor(private readonly logger: Logger) {}

  async start(): Promise<void> {
    const config = new ConfigLoader().load();
    const pool = new Pool({ connectionString: config.databaseUrl });
    const repository = new JobRepository(pool);
    await repository.ensureSchema();

    const metrics = new Metrics();
    const runner = new ScrapeRunner(
      createJobCollectors(config, this.logger, metrics),
      repository,
      new JobEmailNotifier(config, this.logger),
      this.logger,
      metrics,
      config.oracleKeyword ?? "all",
      await repository.listSourceStates(),
    );
    const api = new JobsApi(repository, runner);
    const metricsServer = metrics.startServer(config.metricsPort);
    const scheduler = new JobScheduler(config.timezone, runner, this.logger);
    scheduler.start();

    const server = serve({ fetch: api.app.fetch, port: config.port }, () => {
      this.logger.log("info", "api_listening", `API listening on port ${config.port}`, {
        port: config.port,
      });
      this.logger.log("info", "metrics_listening", `Metrics listening on port ${config.metricsPort}`, {
        port: config.metricsPort,
        path: "/metrics",
      });
    });

    const shutdown = async (signal: string) => {
      this.logger.log("info", "shutdown_requested", `Shutdown requested by ${signal}`, { signal });
      scheduler.stop();
      metricsServer.close();
      server.close();
      await pool.end();
      process.exit(0);
    };

    process.once("SIGTERM", () => void shutdown("SIGTERM"));
    process.once("SIGINT", () => void shutdown("SIGINT"));
  }
}

const logger = new Logger();
new Application(logger).start().catch((error) => {
  logger.log("error", "api_startup_failed", "API startup failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});

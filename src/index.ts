import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { ensureSchema } from "./database.js";
import { createScrapeRunner } from "./runner.js";
import { startScheduler } from "./scheduler.js";

async function main() {
  const config = loadConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });

  await ensureSchema(pool);

  const runner = createScrapeRunner(config, pool);
  const app = createApp(pool, runner);
  const scheduler = startScheduler({ timezone: config.timezone, run: runner.run });

  const server = serve({ fetch: app.fetch, port: config.port }, () => {
    console.log(`API listening on port ${config.port}`);
  });

  async function shutdown(signal: string) {
    console.log(`Received ${signal}, shutting down`);
    scheduler.stop();
    server.close();
    await pool.end();
    process.exit(0);
  }

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("API startup failed", error);
  process.exit(1);
});

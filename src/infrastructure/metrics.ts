import { createServer, type Server } from "node:http";
import client from "prom-client";

export class Metrics {
  readonly register = new client.Registry();

  readonly jobsFoundTotal = new client.Counter({
    name: "scraper_jobs_found_total",
    help: "Total Oracle jobs found by scraper.",
    labelNames: ["keyword"] as const,
    registers: [this.register],
  });

  readonly jobsNewTotal = new client.Counter({
    name: "scraper_jobs_new_total",
    help: "Total new Oracle jobs saved by scraper.",
    labelNames: ["keyword"] as const,
    registers: [this.register],
  });

  readonly jobsFilteredTotal = new client.Counter({
    name: "scraper_jobs_filtered_total",
    help: "Total Oracle jobs filtered by scraper.",
    labelNames: ["reason"] as const,
    registers: [this.register],
  });

  readonly apiDurationSeconds = new client.Histogram({
    name: "scraper_api_duration_seconds",
    help: "Oracle API response duration per page in seconds.",
    buckets: [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
    registers: [this.register],
  });

  readonly apiErrorsTotal = new client.Counter({
    name: "scraper_api_errors_total",
    help: "Total Oracle API errors by status code.",
    labelNames: ["status_code"] as const,
    registers: [this.register],
  });

  readonly lastRunTimestamp = new client.Gauge({
    name: "scraper_last_run_timestamp",
    help: "Unix timestamp of the last successful scraper run.",
    registers: [this.register],
  });

  readonly consecutiveEmptyRuns = new client.Gauge({
    name: "scraper_consecutive_empty_runs",
    help: "Consecutive successful scraper runs that saved zero new jobs.",
    registers: [this.register],
  });

  setConsecutiveEmptyRuns(value: number): void {
    this.consecutiveEmptyRuns.set(value);
  }

  getMetricsText(): Promise<string> {
    return this.register.metrics();
  }

  startServer(port = 9090): Server {
    const server = createServer(async (request, response) => {
      if (request.url !== "/metrics") {
        response.writeHead(404, { "content-type": "text/plain" });
        response.end("Not found");
        return;
      }

      response.writeHead(200, { "content-type": this.register.contentType });
      response.end(await this.getMetricsText());
    });

    server.listen(port);
    return server;
  }
}

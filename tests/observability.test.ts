import assert from "node:assert/strict";
import { test } from "node:test";

import { log } from "../src/logger.js";
import {
  apiDurationSeconds,
  apiErrorsTotal,
  getMetricsText,
  jobsFoundTotal,
  jobsNewTotal,
  lastRunTimestamp,
  register,
  resetMetrics,
  setConsecutiveEmptyRuns,
} from "../src/metrics.js";

test("log emits pino JSON with timestamp, level, event, and flat data fields", () => {
  const writes: string[] = [];

  log("info", "scrape_run_started", { source: "manual" }, {
    write(chunk: string) {
      writes.push(chunk);
    },
  });

  assert.equal(writes.length, 1);
  const entry = JSON.parse(writes[0]) as Record<string, unknown>;

  assert.equal(entry.level, "info");
  assert.equal(entry.event, "scrape_run_started");
  assert.equal(entry.source, "manual");
  assert.equal(typeof entry.timestamp, "string");
  assert.ok(!Object.prototype.hasOwnProperty.call(entry, "data"));
});

test("metrics expose requested Prometheus series", async () => {
  resetMetrics();

  jobsFoundTotal.inc({ keyword: "java" }, 3);
  jobsNewTotal.inc({ keyword: "java" }, 2);
  apiErrorsTotal.inc({ status_code: "500" });
  apiDurationSeconds.observe(0.25);
  lastRunTimestamp.set(1_782_400_000);
  setConsecutiveEmptyRuns(4);

  const body = await getMetricsText();

  assert.match(body, /scraper_jobs_found_total\{keyword="java"\} 3/);
  assert.match(body, /scraper_jobs_new_total\{keyword="java"\} 2/);
  assert.match(body, /scraper_api_errors_total\{status_code="500"\} 1/);
  assert.match(body, /scraper_api_duration_seconds_count 1/);
  assert.match(body, /scraper_last_run_timestamp 1782400000/);
  assert.match(body, /scraper_consecutive_empty_runs 4/);
  assert.equal(register.contentType, "text/plain; version=0.0.4; charset=utf-8");
});

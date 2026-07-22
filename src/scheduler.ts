import cron from "node-cron";
import { log } from "./logger.js";
import type { RunSource } from "./runner.js";

export const SCHEDULED_HOURS = [9, 14, 19] as const;

export function buildCronExpression(): string[] {
  return SCHEDULED_HOURS.map((hour) => `0 ${hour} * * *`);
}

export function startScheduler(options: {
  timezone: string;
  run: (source: RunSource) => Promise<unknown>;
}) {
  const tasks = buildCronExpression().map((expression) =>
    cron.schedule(
      expression,
      () => {
        void options.run("scheduled");
      },
      { timezone: options.timezone },
    ),
  );

  log("info", "scheduler_started", "Scheduler started", {
    timezone: options.timezone,
    hours: [...SCHEDULED_HOURS],
  });

  return {
    stop() {
      for (const task of tasks) {
        task.stop();
      }
    },
  };
}

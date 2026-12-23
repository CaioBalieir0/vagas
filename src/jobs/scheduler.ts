import cron, { type ScheduledTask } from "node-cron";
import type { Logger } from "../infrastructure/logger.js";
import type { ScrapeRunner } from "./runner.js";

const SCHEDULED_HOURS = [9, 14, 19] as const;

export class JobScheduler {
  private tasks: ScheduledTask[] = [];

  constructor(
    private readonly timezone: string,
    private readonly runner: ScrapeRunner,
    private readonly logger: Logger,
  ) {}

  start(): void {
    if (this.tasks.length > 0) return;

    this.tasks = SCHEDULED_HOURS.map((hour) =>
      cron.schedule(`0 ${hour} * * *`, () => {
        void this.runner.run("scheduled");
      }, { timezone: this.timezone }),
    );
    this.logger.log("info", "scheduler_started", "Scheduler started", {
      timezone: this.timezone,
      hours: [...SCHEDULED_HOURS],
    });
  }

  stop(): void {
    for (const task of this.tasks) {
      task.destroy();
    }
    this.tasks = [];
  }
}

# Production-Aware Logging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. User constraints override default workflow: do not create tests, commits, branches, or worktrees.

**Goal:** Emit structured JSON logs in production and colored pretty logs outside production.

**Architecture:** Keep `src/logger.ts` as the single logging boundary. Detect production with `NODE_ENV === "production"`, configure Pino JSON output for production, and use `pino-pretty` for non-production output.

**Tech Stack:** TypeScript, Node.js ESM, Pino, pino-pretty, pnpm.

---

## File Structure

- Modify `package.json`: add `pino-pretty` dependency.
- Modify `src/logger.ts`: add production detection, pretty transport, `message` support, and JSON field naming.
- Modify callers under `src/*.ts`: update `log` calls to pass a human-readable message.
- Modify `docs/superpowers/specs/2026-07-20-production-aware-logging-design.md`: already updated with workflow constraints.

### Task 1: Add Pretty Logger Dependency

**Files:**
- Modify: `package.json`
- Modify: `pnpm-lock.yaml` via `pnpm install`

- [ ] **Step 1: Install `pino-pretty`**

Run:

```bash
pnpm add pino-pretty
```

Expected: `package.json` gains `pino-pretty` under `dependencies`, and `pnpm-lock.yaml` updates.

### Task 2: Update Logger Boundary

**Files:**
- Modify: `src/logger.ts`

- [ ] **Step 1: Replace logger implementation**

Update `src/logger.ts` to:

```ts
import pino, { type DestinationStream, type Level, type LoggerOptions } from "pino";

type LogData = Record<string, unknown>;

const isProduction = process.env.NODE_ENV === "production";

const loggerOptions: LoggerOptions = {
  messageKey: "message",
  timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
  formatters: {
    level(label) {
      return { level: label };
    },
  },
};

function createLogger(stream?: DestinationStream) {
  if (stream) {
    return pino(loggerOptions, stream);
  }

  if (isProduction) {
    return pino(loggerOptions);
  }

  return pino(
    loggerOptions,
    pino.transport({
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:standard",
        ignore: "pid,hostname",
      },
    }),
  );
}

const logger = createLogger();

export function log(
  level: Level,
  event: string,
  message: string,
  data: LogData = {},
  stream?: DestinationStream,
): void {
  const target = stream ? createLogger(stream) : logger;
  target[level]({ event, ...data }, message);
}
```

### Task 3: Update Log Callers

**Files:**
- Modify: `src/index.ts`
- Modify: any other `src/*.ts` files calling `log(...)`

- [ ] **Step 1: Find all `log` calls**

Run:

```bash
rg 'log\(' src
```

Expected: every call to `log` is listed.

- [ ] **Step 2: Update each call to include message**

Use this signature:

```ts
log(level, event, message, data);
```

For `src/index.ts`, the startup logs should become:

```ts
log("info", "api_listening", `API listening on port ${config.port}`, {
  port: config.port,
});
log("info", "metrics_listening", "Metrics listening on port 9090", {
  port: 9090,
  path: "/metrics",
});
```

The shutdown log should become:

```ts
log("info", "shutdown_requested", `Shutdown requested by ${signal}`, { signal });
```

The startup failure log should become:

```ts
log("error", "api_startup_failed", "API startup failed", {
  error: error instanceof Error ? error.message : String(error),
});
```

For other files, use short human-readable messages matching the event name, while preserving structured data.

### Task 4: Verify TypeScript Build

**Files:**
- No file edits expected.

- [ ] **Step 1: Run build**

Run:

```bash
pnpm build
```

Expected: command exits successfully. Do not run tests.

- [ ] **Step 2: Inspect changed files**

Run:

```bash
git diff -- src/logger.ts src/index.ts package.json pnpm-lock.yaml docs/superpowers/specs/2026-07-20-production-aware-logging-design.md docs/superpowers/plans/2026-07-20-production-aware-logging.md
```

Expected: diff only contains the logging change, spec update, plan, and dependency update. Do not commit.

## Self-Review

- Spec coverage: production JSON, non-production pretty logs, `NODE_ENV === "production"`, message field, and no tests/commits/branches/worktrees are covered.
- Placeholder scan: no placeholder tasks remain.
- Type consistency: `log(level, event, message, data, stream?)` is used consistently across the plan.

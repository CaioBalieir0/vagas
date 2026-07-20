# Production-Aware Logging Design

## Goal

Make application logs production-friendly while keeping local development logs readable. Production is defined by `NODE_ENV === "production"`.

## Behavior

In production, logs remain newline-delimited JSON emitted by Pino. Each log should include `timestamp`, `level`, `event`, `message`, and any structured data passed by the caller, such as `port`.

Example:

```json
{"timestamp":"2026-07-20T17:42:29.378Z","level":"info","event":"api_listening","message":"API listening on port 3000","port":3000}
```

Outside production, logs should be formatted with colors and readable output using `pino-pretty`.

## Architecture

`src/logger.ts` remains the central logging module. It detects production using `process.env.NODE_ENV === "production"` and creates the appropriate Pino destination:

- Production: standard structured JSON output.
- Non-production: pretty transport with colors.

The exported `log` helper accepts a level, event name, message, structured data, and optional stream for tests or custom destinations.

## Data Flow

Callers pass a human-readable message and structured fields separately. The logger writes `event` and structured data as object fields, and passes the message as Pino's log message so it is serialized as `message` in JSON.

## Error Handling

Logger creation should not introduce application-specific error handling. If Pino or its transport fails to initialize, the startup failure should surface normally.

## Verification

Build the TypeScript project to verify types. Do not add or run tests for this change.

## Workflow Constraints

Do not create commits, branches, or worktrees for this change.

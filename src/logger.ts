import pino, { type DestinationStream, type Level } from "pino";

type LogData = Record<string, unknown>;

function createLogger(stream?: DestinationStream) {
  return pino(
    {
      timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
      formatters: {
        level(label) {
          return { level: label };
        },
      },
    },
    stream,
  );
}

const logger = createLogger();

export function log(
  level: Level,
  event: string,
  data: LogData = {},
  stream?: DestinationStream,
): void {
  const target = stream ? createLogger(stream) : logger;
  target[level]({ event, ...data });
}

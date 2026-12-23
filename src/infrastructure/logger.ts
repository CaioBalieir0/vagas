import pino, { type DestinationStream, type Level, type LoggerOptions } from "pino";

type LogData = Record<string, unknown>;

const isProduction = process.env.NODE_ENV === "production";

const loggerOptions: LoggerOptions = {
  base: null,
  messageKey: "message",
  timestamp: () => `,"ts":"${new Date().toISOString()}"`,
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
        timestampKey: "ts",
        ignore: "pid,hostname",
      },
    }),
  );
}

export class Logger {
  private readonly logger;

  constructor(stream?: DestinationStream) {
    this.logger = createLogger(stream);
  }

  log(level: Level, event: string, message: string, data: LogData = {}): void {
    this.logger[level]({ event, ...data }, message);
  }
}

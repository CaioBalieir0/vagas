import type { AppConfig } from "../config.js";
import type { Logger } from "../infrastructure/logger.js";
import type { Metrics } from "../infrastructure/metrics.js";
import type { JobCollector } from "./collector.js";
import { HttpClient } from "./http-client.js";
import { NextDataReader } from "./platforms/next-data.js";
import { AshbyCollector } from "./sources/ashby.js";
import { DanfossCollector } from "./sources/danfoss.js";
import { EasyTechCollector } from "./sources/easytech.js";
import { EmbraerCollector } from "./sources/embraer.js";
import { GupyCollector } from "./sources/gupy.js";
import { HitachiCollector } from "./sources/hitachi.js";
import { JnjCollector } from "./sources/jnj.js";
import { LiebherrCollector } from "./sources/liebherr.js";
import { OracleCollector } from "./sources/oracle.js";
import { PrezensaCollector } from "./sources/prezensa.js";
import { RemotarCollector } from "./sources/remotar.js";
import { SantanderCollector } from "./sources/santander.js";
import { TeknoCollector } from "./sources/tekno.js";

export function createJobCollectors(
  config: AppConfig,
  logger: Logger,
  metrics: Metrics,
): readonly JobCollector[] {
  const http = new HttpClient();
  const nextData = new NextDataReader();

  return [
    new OracleCollector(http, logger, config, metrics),
    new GupyCollector(http, logger, nextData),
    new EmbraerCollector(http, logger, config),
    new TeknoCollector(http, logger, nextData),
    new LiebherrCollector(http, logger),
    new AshbyCollector(http, logger),
    new JnjCollector(http, logger),
    new HitachiCollector(http, logger),
    new SantanderCollector(http, logger),
    new DanfossCollector(http, logger),
    new PrezensaCollector(http, logger),
    new EasyTechCollector(http, logger),
    new RemotarCollector(http, logger),
  ];
}

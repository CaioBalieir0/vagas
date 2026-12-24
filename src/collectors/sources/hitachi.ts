import type { Logger } from "../../infrastructure/logger.js";
import type { HttpClient } from "../http-client.js";
import { WorkdayCollector } from "../platforms/workday.js";

export class HitachiCollector extends WorkdayCollector {
  constructor(http: HttpClient, logger: Logger) {
    super(http, logger, {
      source: "hitachi",
      company: "Hitachi",
      label: "Hitachi",
      baseUrl: "https://hitachi.wd1.myworkdayjobs.com/wday/cxs/hitachi/hitachi",
      publicUrl: "https://hitachi.wd1.myworkdayjobs.com/hitachi",
      facets: { locationCountry: ["1a29bb1357b240ab99a2fa755cc87c0e"] },
      searchText: "São Paulo",
      logContext: { country: "Brazil", searchText: "São Paulo" },
      logPages: true,
      requestDelay: 2_000,
      idFromPath: (path) => path?.match(/_(R\d+)(?:-\d+)?$/)?.[1],
      listingMode: "listing-only",
      listingLocationPattern: /(?:^|,\s*)S[ãa]o Paulo,\s*Bra[sz]il$/i,
    });
  }
}

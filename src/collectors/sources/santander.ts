import type { Logger } from "../../infrastructure/logger.js";
import type { HttpClient } from "../http-client.js";
import { WorkdayCollector } from "../platforms/workday.js";

export class SantanderCollector extends WorkdayCollector {
  constructor(http: HttpClient, logger: Logger) {
    super(http, logger, {
      source: "workday",
      company: "santander",
      label: "Santander",
      baseUrl: "https://santander.wd3.myworkdayjobs.com/wday/cxs/santander/SantanderCareers",
      publicUrl: "https://santander.wd3.myworkdayjobs.com/SantanderCareers",
      facets: { locationCountry: ["1a29bb1357b240ab99a2fa755cc87c0e"] },
      searchText: "technology",
      logContext: { country: "Brazil", searchText: "technology" },
      logPages: true,
      requestDelay: 2_000,
      idFromPath: (path) => path?.match(/_(Req\d+)(?:-\d+)?$/)?.[1],
      listingMode: "listing-only",
    });
  }
}

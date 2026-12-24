import type { Logger } from "../../infrastructure/logger.js";
import type { HttpClient } from "../http-client.js";
import { WorkdayCollector } from "../platforms/workday.js";

export class JnjCollector extends WorkdayCollector {
  constructor(http: HttpClient, logger: Logger) {
    super(http, logger, {
      source: "jnj",
      company: "Johnson & Johnson",
      label: "J&J",
      baseUrl: "https://jj.wd5.myworkdayjobs.com/wday/cxs/jj/JJ",
      publicUrl: "https://jj.wd5.myworkdayjobs.com/JJ",
      facets: {
        locations: [
          "ab23c390dc351001cb133ce4840c0000", // São Paulo
          "22c0964533ff1001cb194fade4c20000", // São José dos Campos
        ],
      },
      searchText: "",
      logContext: { locations: ["São Paulo, Brazil", "São José dos Campos, São Paulo, Brazil"] },
      logPages: true,
      requestDelay: 2_000,
      emptyPageRetries: 3,
      idFromPath: (path) => path?.match(/_(R-\d+)(?:-\d+)?$/)?.[1],
      listingMode: "listing-only",
    });
  }
}

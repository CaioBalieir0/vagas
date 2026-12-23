import "dotenv/config";

export interface AppConfig {
  port: number;
  metricsPort: number;
  databaseUrl: string;
  timezone: string;
  oracleDomain: string;
  oracleSiteNumber: string;
  oracleLocationId: string;
  oracleKeyword: string | null;
  oraclePageSize: number;
  oracleRequestDelay: number;
  gupyPageSize: number;
  gupyRequestDelay: number;
  embraerPageSize: number;
  embraerRequestDelay: number;
  resendApiKey: string | null;
  emailFrom: string | null;
  emailTo: string;
}

export class ConfigLoader {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  private readNumber(name: string, fallback: number): number {
    const raw = this.env[name];
    if (!raw) return fallback;

    const value = Number(raw);
    if (!Number.isFinite(value)) {
      throw new Error(`${name} must be a valid number`);
    }

    return value;
  }

  load(): AppConfig {
    const databaseUrl = this.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required");
    }

    return {
      port: this.readNumber("PORT", 3000),
      metricsPort: this.readNumber("METRICS_PORT", 9090),
      databaseUrl,
      timezone: this.env.TZ || "America/Sao_Paulo",
      oracleDomain: this.env.ORACLE_DOMAIN || "eeho.fa.us2.oraclecloud.com",
      oracleSiteNumber: this.env.ORACLE_SITE_NUMBER || "CX_45001",
      oracleLocationId: this.env.ORACLE_LOCATION_ID || "300000000106728",
      oracleKeyword: this.env.ORACLE_KEYWORD || null,
      oraclePageSize: this.readNumber("ORACLE_PAGE_SIZE", 25),
      oracleRequestDelay: this.readNumber("ORACLE_REQUEST_DELAY", 600),
      gupyPageSize: this.readNumber("GUPY_PAGE_SIZE", 50),
      gupyRequestDelay: this.readNumber("GUPY_REQUEST_DELAY", 600),
      embraerPageSize: this.readNumber("EMBRAER_PAGE_SIZE", 20),
      embraerRequestDelay: this.readNumber("EMBRAER_REQUEST_DELAY", 600),
      resendApiKey: this.env.RESEND_API_KEY || null,
      emailFrom: this.env.EMAIL_FROM || null,
      emailTo: this.env.EMAIL_TO || "caiobalieiro676@gmail.com",
    };
  }
}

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

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;

  const value = Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`${name} must be a valid number`);
  }

  return value;
}

export function loadConfig(): AppConfig {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  return {
    port: readNumber("PORT", 3000),
    metricsPort: readNumber("METRICS_PORT", 9090),
    databaseUrl,
    timezone: process.env.TZ || "America/Sao_Paulo",
    oracleDomain: process.env.ORACLE_DOMAIN || "eeho.fa.us2.oraclecloud.com",
    oracleSiteNumber: process.env.ORACLE_SITE_NUMBER || "CX_45001",
    oracleLocationId: process.env.ORACLE_LOCATION_ID || "300000000106728",
    oracleKeyword: process.env.ORACLE_KEYWORD || null,
    oraclePageSize: readNumber("ORACLE_PAGE_SIZE", 25),
    oracleRequestDelay: readNumber("ORACLE_REQUEST_DELAY", 600),
    gupyPageSize: readNumber("GUPY_PAGE_SIZE", 50),
    gupyRequestDelay: readNumber("GUPY_REQUEST_DELAY", 600),
    embraerPageSize: readNumber("EMBRAER_PAGE_SIZE", 20),
    embraerRequestDelay: readNumber("EMBRAER_REQUEST_DELAY", 600),
    resendApiKey: process.env.RESEND_API_KEY || null,
    emailFrom: process.env.EMAIL_FROM || null,
    emailTo: process.env.EMAIL_TO || "caiobalieiro676@gmail.com",
  };
}

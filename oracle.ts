import { Pool } from "pg";
import { loadConfig } from "./src/config.js";
import { ensureSchema, saveNewJobs } from "./src/database.js";
import { fetchAllJobs, normalizeJob } from "./src/oracle.js";

async function main() {
  const config = loadConfig();
  const pool = new Pool({ connectionString: config.databaseUrl });

  try {
    await ensureSchema(pool);
    const jobs = await fetchAllJobs(config);
    const normalizedJobs = jobs.map(normalizeJob);
    const newJobs = await saveNewJobs(pool, normalizedJobs);
    console.log(`Saved ${newJobs.length} new job(s)`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("CLI run failed", error);
  process.exit(1);
});

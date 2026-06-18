import type { Pool } from "pg";
import type { NormalizedJob } from "./oracle.js";

export async function ensureSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS oracle_jobs (
      id            TEXT PRIMARY KEY,
      title         TEXT NOT NULL,
      location      TEXT,
      country       TEXT,
      posted_date   TEXT,
      description   TEXT,
      hot_job       BOOLEAN DEFAULT false,
      trending      BOOLEAN DEFAULT false,
      job_url       TEXT,
      found_at      TIMESTAMPTZ DEFAULT NOW()
    );
  `);
}

export async function listJobs(pool: Pool): Promise<NormalizedJob[]> {
  const result = await pool.query<{
    id: string;
    title: string;
    location: string | null;
    country: string | null;
    posted_date: string | null;
    description: string;
    hot_job: boolean;
    trending: boolean;
    job_url: string;
  }>(`
    SELECT id, title, location, country, posted_date, description, hot_job, trending, job_url
    FROM oracle_jobs
    ORDER BY found_at DESC
  `);

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    location: row.location,
    country: row.country,
    postedDate: row.posted_date,
    description: row.description,
    hotJob: row.hot_job,
    trending: row.trending,
    jobUrl: row.job_url,
  }));
}

export async function saveNewJobs(
  pool: Pool,
  jobs: NormalizedJob[],
): Promise<NormalizedJob[]> {
  const newJobs: NormalizedJob[] = [];

  for (const job of jobs) {
    const result = await pool.query(
      `INSERT INTO oracle_jobs
        (id, title, location, country, posted_date, description, hot_job, trending, job_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO NOTHING`,
      [
        job.id,
        job.title,
        job.location,
        job.country,
        job.postedDate,
        job.description,
        job.hotJob,
        job.trending,
        job.jobUrl,
      ],
    );

    if (result.rowCount === 1) {
      newJobs.push(job);
    }
  }

  return newJobs;
}

export async function checkDatabase(pool: Pool): Promise<boolean> {
  await pool.query("SELECT 1");
  return true;
}

import type { Pool } from "pg";
import type { JobSource, NormalizedJob } from "../jobs/job.js";

export class JobRepository {
  constructor(private readonly pool: Pool) {}

  async ensureSchema(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS jobs (
        id           TEXT PRIMARY KEY,
        source       TEXT NOT NULL,
        company      TEXT NOT NULL,
        external_id  TEXT NOT NULL,
        title        TEXT NOT NULL,
        location     TEXT,
        country      TEXT,
        posted_date  TEXT,
        description  TEXT,
        hot_job      BOOLEAN DEFAULT false,
        trending     BOOLEAN DEFAULT false,
        job_url      TEXT,
        found_at     TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (source, company, external_id)
      );
    `);
  }

  async listJobs(): Promise<NormalizedJob[]> {
    const result = await this.pool.query<{
      id: string;
      source: JobSource;
      company: string;
      external_id: string;
      title: string;
      location: string | null;
      country: string | null;
      posted_date: string | null;
      description: string;
      hot_job: boolean;
      trending: boolean;
      job_url: string;
    }>(`
      SELECT id, source, company, external_id, title, location, country, posted_date, description, hot_job, trending, job_url
      FROM jobs
      ORDER BY found_at DESC
    `);

    return result.rows.map((row) => ({
      id: row.id,
      source: row.source,
      company: row.company,
      externalId: row.external_id,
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

  async syncJobs(
    jobs: NormalizedJob[],
    syncedSources: JobSource[],
  ): Promise<NormalizedJob[]> {
    const uniqueJobs = Array.from(new Map(jobs.map((job) => [job.id, job])).values());
    const sources = Array.from(new Set(syncedSources));

    if (sources.length === 0) return [];

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const existingResult = await client.query<{ id: string }>(
        "SELECT id FROM jobs WHERE source = ANY($1::text[])",
        [sources],
      );
      const existingIds = new Set(existingResult.rows.map((row) => row.id));
      const newJobs = uniqueJobs.filter((job) => !existingIds.has(job.id));

      await client.query(
        `INSERT INTO jobs
          (id, source, company, external_id, title, location, country, posted_date, description, hot_job, trending, job_url)
         SELECT * FROM unnest(
           $1::text[],
           $2::text[],
           $3::text[],
           $4::text[],
           $5::text[],
           $6::text[],
           $7::text[],
           $8::text[],
           $9::text[],
           $10::boolean[],
           $11::boolean[],
           $12::text[]
         )
         ON CONFLICT (source, company, external_id) DO NOTHING`,
        [
          uniqueJobs.map((job) => job.id),
          uniqueJobs.map((job) => job.source),
          uniqueJobs.map((job) => job.company),
          uniqueJobs.map((job) => job.externalId),
          uniqueJobs.map((job) => job.title),
          uniqueJobs.map((job) => job.location),
          uniqueJobs.map((job) => job.country),
          uniqueJobs.map((job) => job.postedDate),
          uniqueJobs.map((job) => job.description),
          uniqueJobs.map((job) => job.hotJob),
          uniqueJobs.map((job) => job.trending),
          uniqueJobs.map((job) => job.jobUrl),
        ],
      );

      await client.query(
        "DELETE FROM jobs WHERE source = ANY($1::text[]) AND NOT (id = ANY($2::text[]))",
        [sources, uniqueJobs.map((job) => job.id)],
      );

      await client.query("COMMIT");
      return newJobs;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async checkDatabase(): Promise<boolean> {
    await this.pool.query("SELECT 1");
    return true;
  }
}

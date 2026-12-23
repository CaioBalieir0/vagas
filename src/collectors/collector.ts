import type { JobSource, NormalizedJob } from "../jobs/job.js";

export type CollectionResult = NormalizedJob[] | {
  jobs: NormalizedJob[];
  detailedJobIds: string[];
  warning: string | null;
};

export interface JobCollector {
  readonly name: string;
  readonly source: JobSource;
  collect(): Promise<CollectionResult>;
}

export abstract class BaseJobCollector<Job> implements JobCollector {
  abstract readonly name: string;
  abstract readonly source: JobSource;

  async collect(): Promise<NormalizedJob[]> {
    const jobs = await this.fetchJobs();
    const included = jobs.filter((job) => this.shouldInclude(job));
    this.logFilterResult(jobs.length, included.length);
    return included.map((job) => this.normalizeJob(job));
  }

  protected abstract fetchJobs(): Promise<Job[]>;
  protected abstract normalizeJob(job: Job): NormalizedJob;

  protected shouldInclude(_job: Job): boolean {
    return true;
  }

  protected logFilterResult(_total: number, _included: number): void {}
}

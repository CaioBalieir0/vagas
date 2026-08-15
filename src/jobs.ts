export type JobSource =
  | "oracle"
  | "gupy"
  | "izirh"
  | "mindsight"
  | "liebherr"
  | "ashby"
  | "workday"
  | "jnj"
  | "danfoss"
  | "prezensa";

export interface NormalizedJob {
  id: string;
  source: JobSource;
  company: string;
  externalId: string;
  title: string;
  location: string | null;
  country: string | null;
  postedDate: string | null;
  description: string;
  hotJob: boolean;
  trending: boolean;
  jobUrl: string;
}

export function buildJobId(source: JobSource, company: string, externalId: string) {
  return `${source}:${company}:${externalId}`;
}

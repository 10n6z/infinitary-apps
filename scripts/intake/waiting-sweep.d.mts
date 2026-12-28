import type { TaskAnswer } from "./in-flight.mjs";
import type { Work } from "./outside-issue.mjs";
export type Sweep =
  | { reads: { file: string; command: string }[]; drop?: undefined; rounds?: undefined; unnamed?: undefined }
  | { reads?: undefined; drop: string[]; rounds: string[][]; unnamed: string[] };
export function sweep(answers: Record<string, TaskAnswer | unknown[]>, options: { repo: string; now: number; work: Map<number, Work> }): Sweep;

import type { TurnFacts } from "./whose-turn.mjs";
export type TurnItem = { number: number; labels: string[]; head: string | null; facts: TurnFacts };
export type Points = { spent: number; left: number | null };
export const PAGE: Readonly<{ issues: number; pullRequests: number }>;
export function writers(script: { github: unknown; owner: string; repo: string }): (login: string) => Promise<boolean>;
/** One item from its GraphQL node, or null when intake does not answer it. */
export function factsOf(
  node: unknown,
  options: { canWrite: (login: string) => Promise<boolean>; crewmateLine: string; comments?: unknown[] },
): Promise<TurnItem | null>;
export function turnReader(script: { github: unknown; owner: string; repo: string; crewmateLine?: string }): {
  open(): Promise<{ items: TurnItem[]; points: Points }>;
  one(number: number): Promise<TurnItem | null>;
};

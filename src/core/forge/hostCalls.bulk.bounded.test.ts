import { expect, it } from "vitest";
import { HostCalls, readingRun } from "./hostCalls";

/**
 * INF-21726's approved plan, as one rule: a task waits before one more
 * finished run or log exactly when it has read over 100 of them in the
 * host's hour and 4,000 of the 5,000 calls other programs can share are
 * used, the line the captain kept when asked again. So nobody else ever waits for it, and what a task already read never
 * waits. Every order of five events runs on the real class through its own
 * fetch; the expected answers are worked out from the events alone.
 */

const MINUTE = 60_000;
const EVENTS = [
  "a reads 51",
  "b reads 51",
  "a reads one again",
  "others 900",
  "4 minutes",
] as const;
type Event = (typeof EVENTS)[number];
const STEPS = 5;
const START = Date.parse("2026-12-28T13:40:00Z");
const RESET = START + 30 * MINUTE;
const ORDERS = EVENTS.length ** STEPS;
const orderOf = (index: number): Event[] =>
  Array.from(
    { length: STEPS },
    (_, step) => EVENTS[Math.floor(index / EVENTS.length ** step) % EVENTS.length] ?? "4 minutes",
  );

async function run(order: Event[], usedBefore: number): Promise<{ broken?: string; held: number }> {
  let now = START;
  let used = usedBefore;
  const calls = new HostCalls({ now: () => now, log: () => {} });
  const send = calls.hearing("github", () => "github.com", "", (async () => {
    used += 1;
    return {
      status: 200,
      headers: new Headers({
        "x-ratelimit-limit": "15000",
        "x-ratelimit-used": String(used),
        "x-ratelimit-reset": String(RESET / 1000),
        "x-ratelimit-resource": "core",
      }),
    } as Response;
  }) as typeof fetch);
  const items = { a: new Set<number>(), b: new Set<number>() };
  await send("/repos/octo/meter/actions/runs/1");

  const waits = (task: "a" | "b", item: number): boolean =>
    items[task].size > 100 && !items[task].has(item) && used >= 4000;

  let held = 0;
  for (const [step, event] of order.entries()) {
    const at = `${usedBefore} used, then ${order.slice(0, step + 1).join(" | ")}`;
    if (event === "4 minutes") now += 4 * MINUTE;
    else if (event === "others 900") {
      used += 899;
      await send("/repos/octo/meter/actions/runs/1");
    } else {
      const task = event === "b reads 51" ? "b" : "a";
      const again = event === "a reads one again";
      for (let read = 0; read < (again ? 1 : 51); read++) {
        const item = again ? 1 : items[task].size + 1;
        const expected = waits(task, item);
        let refusal = "";
        await readingRun({ caller: task, place: "GitHub", item: `run ${item}` }, async () => {
          await send(`/repos/octo/meter/actions/runs/${item}`);
          return { value: undefined, finished: true };
        }).catch((caught: Error) => {
          refusal = caught.message;
        });
        const waited = refusal.includes("finished runs and logs on this count");
        if (waited !== expected)
          return {
            broken: `${task} ${waited ? "waited" : "went on"}, read ${read + 1}: ${at}`,
            held,
          };
        if (waited) held += 1;
        // The even share of the app's own limit may still stop one; the other check owns that rule.
        if (refusal) break;
        items[task].add(item);
      }
    }
  }
  return { held };
}

it.each([2150, 3000, 3850])(
  "holds a task's bulk reading by the plan's rule in every order of five events, from %d calls used",
  async (usedBefore) => {
    let held = 0;
    for (let index = 0; index < ORDERS; index++) {
      const outcome = await run(orderOf(index), usedBefore);
      if (outcome.broken) expect.fail(outcome.broken);
      held += outcome.held;
    }
    expect(ORDERS).toBe(3125);
    expect(held).toBeGreaterThan(0);
  },
);

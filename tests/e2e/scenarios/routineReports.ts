import type { Scenario } from "../mockProvider";
import { calledTool, sinceLastUser } from "../providerRequest";

/**
 * Crewmates that report when the journey says, so it places each report
 * against the first mate's turns (outside request #1748). The captain's words
 * carry the steers of one first mate turn as JSON, and each steer says how
 * long its crewmate takes, whether it asks for the first mate, and its report.
 */
export const CREW_TITLES = [
  "Sort the north charts",
  "Sort the south charts",
  "Sort the east charts",
];
export const SETUP_REPORT = "The charts are open and nothing is sorted yet.";

const PASS_ON = "Pass these on, one steer each: ";

export type Order = { task: string; afterMs: number; asks?: true; says: string };

/** The captain's message that has the first mate steer each crewmate in one turn. */
export const passOn = (orders: readonly Order[]): string =>
  PASS_ON +
  JSON.stringify(
    orders.map(({ task, afterMs, asks, says }) => ({
      task_id: task,
      message: `${asks ? "Ask the first mate" : "Report plainly"} after ${afterMs} ms: ${says}`,
      // A steer that expects an answer sends a wake of its own, at once, when none comes.
      response_mode: "guidance-only",
    })),
  );

export const routineReportsScenario: Scenario = () => (request) => {
  const { body, isFirstmate, wantsStream } = request;
  if (!wantsStream) return undefined;
  const turn = sinceLastUser(body);
  if (isFirstmate) {
    const orders = turn.user.split(PASS_ON)[1];
    if (!orders) return undefined;
    if (turn.results.length > 0) return { text: "Passed on." };
    const steers = JSON.parse(orders.slice(0, orders.lastIndexOf("]") + 1)) as {
      task_id: string;
      message: string;
      response_mode: "guidance-only";
    }[];
    return { calls: steers.map((args) => ({ name: "steer_crewmate", args })) };
  }
  if (!CREW_TITLES.some((title) => body.includes(title))) return undefined;
  if (turn.results.length > 0) return { text: "Reported." };
  const order = /(Ask the first mate|Report plainly) after (\d+) ms: ([^\n]+)/.exec(turn.user);
  if (order) {
    const text = order[3] ?? "";
    const asks = order[1] === "Ask the first mate";
    return {
      calls: [
        {
          name: "report",
          args: asks ? { text, needs_firstmate: "Choose the next chart." } : { text },
        },
      ],
      afterMs: Number(order[2]),
    };
  }
  if (calledTool(body, "report")) return undefined;
  // An ask goes at once, so no setup report still waits when the journey starts.
  return {
    calls: [
      {
        name: "report",
        args: { text: SETUP_REPORT, needs_firstmate: "Say which chart is first." },
      },
    ],
  };
};

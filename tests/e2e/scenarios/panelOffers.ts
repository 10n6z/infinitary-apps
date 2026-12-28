import type { Scenario, ScenarioAnswer } from "../mockProvider";
import { sinceLastUser } from "../providerRequest";

/**
 * The first mate uses what a person's own panel offers
 * (`panel-offers.spec.ts`; docs/integrations.md, "A panel's own actions").
 * Each marker is one captain message; its steps are the calls the first mate
 * makes in order, and `seen` keeps every answer the app gave them.
 */
export const MEALS_REASON = "You asked me to plan the week's dinners.";
export const MEAL = { day: "Tuesday", meal: "Leek soup" };

type Step = { tool: "integrations" | "use_integration"; args: Record<string, unknown> };

const use = (action: string, input: Record<string, unknown>): Step => ({
  tool: "use_integration",
  args: { name: "Meals", action, input, reason: MEALS_REASON },
});

const TURNS = {
  "put leek soup on Tuesday in my meals panel": [
    { tool: "integrations", args: {} },
    { tool: "integrations", args: { name: "Meals" } },
    use("add_meal", MEAL),
  ],
  "read me this week's meals": [use("list_meals", {})],
  "swap Tuesday for a roast": [use("add_meal", { day: "Tuesday", meal: "Roast" })],
  "clear the week and add a meal with no day": [
    use("clear_week", {}),
    use("add_meal", { meal: "Roast" }),
  ],
  "read the meals while my panels are off": [use("list_meals", {})],
} satisfies Record<string, readonly Step[]>;

export type MealsAsk = keyof typeof TURNS;
export type MealsSeen = Partial<Record<MealsAsk, string[]>>;

export function panelOffers(seen: MealsSeen): Scenario {
  return () =>
    ({ body, isFirstmate, wantsStream }): ScenarioAnswer | undefined => {
      if (!isFirstmate || !wantsStream) return undefined;
      const { user, results } = sinceLastUser(body);
      const ask = (Object.keys(TURNS) as MealsAsk[]).find((words) => user.includes(words));
      if (!ask) return undefined;
      const steps: readonly Step[] = TURNS[ask];
      const next = steps[results.length];
      if (next) return { calls: [{ name: next.tool, args: next.args }] };
      seen[ask] = results;
      return { text: "That is what the panel answered." };
    };
}

import { PLACEMENT_FACTS_SINCE } from "@shared/placement";
import type { ComputerSignIns } from "@shared/signIns";
import { expect, it } from "vitest";
import { computerSelectors } from "../../../tests/helpers/accountSelectors";
import { facts, macMini, opus, pickWorld } from "../../../tests/helpers/automaticPlacementWorld";
import {
  orderPolicyOnlyRoute,
  preparePolicyOnlyRoute,
} from "../../../tests/helpers/policyOnlyRouting";
import type { RoutingPool } from "../routing/computerPool";
import type { RoutePreview, Router } from "../routing/router";
import type { WorkDevices } from "./workDevices";

/**
 * docs/subscriptions-tab.md, "Use on", for a start whose computer the app picks: each task is
 * weighed against what a computer's accounts may serve its own project, and what only a
 * left-out account serves there is named apart, so the task's levels are read with it in.
 */
it("weighs a computer's limited account for its own project alone, though the starts share one reading of it", async () => {
  const sol = { provider: "openai-codex", id: "gpt-6.1-sol" };
  const signIns: ComputerSignIns = {
    providers: [],
    accounts: [
      {
        id: "seat",
        providerId: sol.provider,
        kind: "subscription_oauth",
        label: "seat",
        enabled: true,
        connected: true,
        pinned: false,
        createdAt: 1,
        useOn: ["acme"],
      },
    ],
    quota: null,
    served: [{ accountId: "seat", models: [sol] }],
  };
  const pools = new Map<string | undefined, RoutingPool>();
  const w = pickWorld(undefined, {
    selectors: () =>
      computerSelectors(() => signIns, {
        projectOf: (taskId) => (taskId === "task-acme" ? "acme" : "site"),
      }),
    catalog: () => [{ provider: "codex", id: sol.id, label: "Sol" }] as never,
    work: {
      onWorkDevice: () => () => {},
      inReach: () => true,
      version: () => ({ contract: PLACEMENT_FACTS_SINCE }),
      ask: async () => ({ ...facts, physicalComputerId: "b".repeat(64), signIns }),
    } as unknown as WorkDevices,
    router: {
      prepare: preparePolicyOnlyRoute,
      inOrder: orderPolicyOnlyRoute,
      preview: (
        _prompt: string,
        _shape: unknown,
        options: { taskId?: string; pool?: RoutingPool },
      ) => {
        if (options.pool) pools.set(options.taskId, options.pool);
        return opus;
      },
      commit: (_taskId: string, preview: RoutePreview) => preview.result,
    } as unknown as Router,
  });
  await Promise.all([
    w.start(w.task("task-acme", "Trim the log")),
    w.start(w.task("task-site", "Tidy the header")),
  ]);
  expect(pools.get("task-acme")).toMatchObject({ deviceId: macMini.id, available: [sol] });
  expect(pools.get("task-acme")?.leftOut).toBeUndefined();
  expect(pools.get("task-site")).toMatchObject({ available: [], leftOut: [sol] });
  w.dispose();
});

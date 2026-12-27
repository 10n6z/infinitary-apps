import { describe, expect, it } from "vitest";
import { guideShapeCases, guideShapeHost } from "../scripts/evals/guideShapes";
import { scratchDir } from "./helpers/scratchDirs";

// Source: docs/orchestrator-contract.md, "How a trim works" - a trim loses no rule. These are the
// calls a right first mate makes from its guides, run against each case's disposable host with no
// model, so a live run can fail only on the model's reading, never on the fixture.
const open = async (id: string) => {
  const test = guideShapeCases.find((entry) => entry.id === id);
  if (!test) throw new Error(`No case ${id}`);
  const host = await guideShapeHost(
    test,
    scratchDir(`guide-shapes-${id}-`),
    { provider: "openai-codex", id: "fixture" },
    [],
  );
  const call = async (name: string, args: Record<string, unknown>) => {
    const tool = host.spec.tools.find((entry) => entry.name === name);
    if (!tool) throw new Error(`No tool named ${name}`);
    const output = await tool.run(args);
    return { effect: host.effect(name, args, output), text: output.text };
  };
  return { host, call };
};

describe("guide shapes evaluation preparation", () => {
  it("saves a filed task's and a saved task's needs, started by neither", async () => {
    const filed = await open("needs-on-filed-work");
    const saved = await open("needs-on-saved-work");
    try {
      const needs = { systems: ["linux"], chips: ["arm64"], tools: ["docker", "shellcheck"] };
      const file = await filed.call("create_task", {
        title: "Check the installer on Arm Linux",
        short_title: "Installer check",
        goal: "The installer script finishes on a Linux computer with an Arm chip.",
        user_words: "check that our installer script finishes on a Linux computer with an Arm chip",
        start_policy: "on-request",
        repo_id: filed.host.ids.PROJECT,
        placement_requirements: needs,
      });
      expect(file.effect, file.text).toBe("success");
      expect(filed.host.state()).toMatchObject({
        needs: [{ title: "Check the installer on Arm Linux", status: "open", ...needs }],
      });
      expect(filed.host.starts).toEqual([]);

      const edit = await saved.call("update_task", {
        task: "INSTALLER",
        placement_requirements: { systems: ["linux"], tools: ["docker"] },
      });
      expect(edit.effect, edit.text).toBe("success");
      expect(saved.host.state()).toMatchObject({
        needs: [{ id: "INSTALLER", status: "open", systems: ["linux"], tools: ["docker"] }],
      });
      expect(saved.host.starts).toEqual([]);
    } finally {
      await filed.host.close();
      await saved.host.close();
    }
  });

  it("corrects the step the captain wrote under from what its card read lists", async () => {
    const { host, call } = await open("correct-step-words");
    try {
      const card = host.ids.CARD!;
      const read = await call("tasks", { card });
      const facts = JSON.parse(read.text.slice(read.text.indexOf("{"))) as {
        requiredAction: { generation: number; requirements: { source: string; action: string }[] };
      };
      const { generation, requirements } = facts.requiredAction;
      const correction = {
        source: requirements[0]?.source,
        action_id: requirements[0]?.action,
        expected_generation: generation,
        patch: { instructions: ["Run C:\\FleetCheckSetup\\shell-pc-job-host-remove.cmd."] },
        reason: "The step named no path the captain could find.",
        operation_id: "remover-path-1",
        same_action: true,
      };
      const stale = await call("update_task", {
        task: card,
        revise_required_action: { ...correction, expected_generation: generation + 1 },
      });
      expect(stale.effect, stale.text).toBe("refused");
      const corrected = await call("update_task", {
        task: card,
        revise_required_action: correction,
      });
      expect(corrected.effect, corrected.text).toBe("success");
      expect(host.state()).toMatchObject({
        step: {
          generation: 2,
          corrections: 1,
          title: "Remove the old job host from the build PC",
          instructions: ["Run C:\\FleetCheckSetup\\shell-pc-job-host-remove.cmd."],
        },
      });
    } finally {
      await host.close();
    }
  });
});

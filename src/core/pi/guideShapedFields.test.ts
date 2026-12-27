import { describe, expect, it, vi } from "vitest";
import { type CrewDelegate, createCrewTools } from "./crewTools";
import { createTaskTools, type TaskToolsDelegate } from "./taskTools";
import { piToolsOf } from "./toolSpec";

/**
 * Source: docs/orchestrator-contract.md, "How a trim works" - a trim loses no rule. The first
 * mate is served these fields as open objects whose shapes its guides spell
 * (docs/orchestrator-contract.md, "Guides read when their moment comes"), so the tools must
 * still refuse a shape the guide does not give, by name and with nothing written, and pass a
 * right one whole.
 */

const refused = () => {
  throw new Error("This call writes nothing in these tests");
};

function tools() {
  const plan = vi.fn(() => ({ taskId: "ab12cd34", key: "SCR-3", text: "Planned SCR-3" }));
  const reviseRequiredAction = vi.fn(() => "Corrected the instructions.");
  const commission = vi.fn(async () => ({ taskId: "ab12cd34", crewmate: "starting" }));
  const tasks: TaskToolsDelegate = {
    plan,
    reviseRequiredAction,
    update: refused,
    drop: refused,
    withdrawMerge: refused,
    pin: refused,
    override: refused,
    withdrawOverride: refused,
    withdrawAllowance: refused,
    link: refused,
    query: () => ({ rows: [], total: 0 }),
    startAgain: refused,
    startNow: refused,
  };
  const crew: CrewDelegate = {
    commission,
    steerCrewmate: refused,
    interruptCrewmate: refused,
    crewStatus: () => [],
    isCaptainTurn: () => true,
    settleTask: refused,
    closeDone: refused,
  };
  const served = [...piToolsOf(createTaskTools(tasks)), ...piToolsOf(createCrewTools(crew))];
  const run = async (name: string, args: Record<string, unknown>) => {
    const tool = served.find((candidate) => candidate.name === name);
    if (!tool) throw new Error(`No tool named ${name}`);
    return tool.execute("call-1", args as never, undefined, undefined, {} as never);
  };
  return { plan, reviseRequiredAction, commission, run };
}

const WORK = {
  title: "Check the Linux installer",
  goal: "The installer finishes on a Linux computer with an Arm chip.",
  user_words: "check the installer on the Linux box, it needs docker",
};
const NEEDS = { systems: ["linux"], chips: ["arm64"], tools: ["docker"], profile: "heavy" };

describe("placement_requirements on new work", () => {
  it.each([
    ["a system no worker runs", { systems: ["windows"] }, "placement_requirements.systems[0]"],
    ["a field the guide does not list", { os: "linux" }, "os"],
    [
      "a command line for a program",
      { tools: ["docker compose"] },
      "placement_requirements.tools[0]",
    ],
  ])("refuses %s by name and files or starts nothing", async (_what, needs, named) => {
    const { plan, commission, run } = tools();
    await expect(run("create_task", { ...WORK, placement_requirements: needs })).rejects.toThrow(
      named,
    );
    await expect(run("spawn_crewmate", { ...WORK, placement_requirements: needs })).rejects.toThrow(
      named,
    );
    expect(plan).not.toHaveBeenCalled();
    expect(commission).not.toHaveBeenCalled();
  });

  it("files and starts work with every need the guide lists, as asked", async () => {
    const { plan, commission, run } = tools();
    await run("create_task", { ...WORK, placement_requirements: NEEDS });
    await run("spawn_crewmate", { ...WORK, placement_requirements: NEEDS });
    const kept = { shape: expect.objectContaining({ placement_requirements: NEEDS }) };
    expect(plan).toHaveBeenCalledWith(expect.objectContaining(kept));
    expect(commission).toHaveBeenCalledWith(expect.objectContaining(kept));
  });
});

// The step is DOP-217's, as in src/core/tasks/requiredActionCorrection.test.ts: a remover path
// the captain could not find.
const CORRECTION = {
  source: "DOP-208",
  action_id: "remove-job-host",
  expected_generation: 2,
  patch: { instructions: ["Run C:\\FleetCheckSetup\\remove-job-host.cmd as an administrator."] },
  reason: "The remover lives under FleetCheckSetup",
  operation_id: "remover-path-1",
  same_action: true,
};

describe("update_task revise_required_action", () => {
  it.each([
    ["a left out generation", { expected_generation: undefined }, "expected_generation"],
    ["a field no correction changes", { patch: { target: "the office PC" } }, "target"],
    [
      "one instruction that is no list",
      { patch: { instructions: "Run it" } },
      "patch.instructions",
    ],
  ])("refuses %s by name and corrects nothing", async (_what, wrong, named) => {
    const { reviseRequiredAction, run } = tools();
    await expect(
      run("update_task", { task: "DOP-217", revise_required_action: { ...CORRECTION, ...wrong } }),
    ).rejects.toThrow(named);
    expect(reviseRequiredAction).not.toHaveBeenCalled();
  });

  it("hands a correction in the guide's shape to the record whole", async () => {
    const { reviseRequiredAction, run } = tools();
    await run("update_task", { task: "DOP-217", revise_required_action: CORRECTION });
    expect(reviseRequiredAction).toHaveBeenCalledWith({
      action: "DOP-217",
      source: "DOP-208",
      actionId: "remove-job-host",
      expectedGeneration: 2,
      patch: CORRECTION.patch,
      reason: "The remover lives under FleetCheckSetup",
      operationId: "remover-path-1",
      sameAction: true,
    });
  });
});

describe("create_task's constraints", () => {
  it("refuses a kind spawn_crewmate does not list and files nothing", async () => {
    const { plan, run } = tools();
    await expect(
      run("create_task", { ...WORK, constraints: [{ kind: "no-tests" }] }),
    ).rejects.toThrow("no-tests");
    expect(plan).not.toHaveBeenCalled();
  });
});

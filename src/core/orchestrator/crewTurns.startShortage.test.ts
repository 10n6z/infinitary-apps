/**
 * A crewmate's turn whose client the system refused to start for want of
 * room (`ClientStartShortage`): the task stays open, its words wait unspent
 * and go again by themselves after a growing pause, and its timeline says
 * what it waits for. Each case drives a real CrewSupervisor through the crew
 * harness (tests/helpers/crewHarness.ts) and reads the record and the lane.
 */
import { failureProblem } from "@shared/plainProblem";
import { describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { CLAUDE_CONTROL_PROFILE } from "../claude/claudeQueryCore";
import { ClientStartShortage } from "../session/session";
import { INBOX_BACKOFF_MS } from "../storage/inboxStore";

fakeCrewTimersEachTest();

const REFUSED = "Failed to spawn Claude Code process: spawn /opt/claude EAGAIN";

describe("a crewmate's client the computer had no room to start", () => {
  it("keeps the task open and sends its words again after growing pauses", async () => {
    const crewmate = fakeCrewmate({ controlProfile: CLAUDE_CONTROL_PROFILE });
    const { supervisor, tasks, inbox } = setup(crewmate);
    const { taskId } = await supervisor.intake.commission({
      title: "Inspect the hatch",
      intent: intentOf("inspect the hatch"),
    });
    await vi.waitFor(() => expect(crewmate.promptCalls).toHaveLength(1));
    const first = crewmate.promptCalls[0];

    crewmate.failPrompt(new ClientStartShortage("EAGAIN", REFUSED));
    await tick();

    expect(tasks.get(taskId)?.status).toBe("active");
    const rows = inbox.allFor(taskId);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.deliveredAt).toBeNull();
      expect(row.attempts).toBe(0);
      expect(row.failures).toBe(1);
      expect(row.refusals).toBe(0);
    }
    const failed = tasks.timeline(taskId).filter((event) => event.kind === "failed");
    expect(failed).toHaveLength(1);
    const data = failed[0]?.data as Record<string, unknown>;
    expect(data).toMatchObject({ startShortage: true, retry: { failures: 1 } });
    expect(failureProblem(data, failed[0]?.text ?? "", true)).toBe(
      "the computer had no room to start the crewmate's program - the app tries again on its own",
    );

    // Nothing goes again before the first pause is over.
    await vi.advanceTimersByTimeAsync((INBOX_BACKOFF_MS[0] ?? 0) - 1_000);
    expect(crewmate.promptCalls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2_000);
    await vi.waitFor(() => expect(crewmate.promptCalls).toHaveLength(2));
    expect(crewmate.promptCalls[1]).toBe(first);

    // A second refusal waits longer, and the task is still open.
    const before = Date.now();
    crewmate.failPrompt(new ClientStartShortage("EAGAIN", REFUSED));
    await tick();
    expect(tasks.get(taskId)?.status).toBe("active");
    for (const row of inbox.allFor(taskId)) {
      expect(row.failures).toBe(2);
      expect(row.nextAttemptAt).toBeGreaterThanOrEqual(before + (INBOX_BACKOFF_MS[1] ?? 0));
    }

    // Once the computer has room the same words go through, and the turn ends cleanly.
    await vi.advanceTimersByTimeAsync((INBOX_BACKOFF_MS[1] ?? 0) + 1_000);
    await vi.waitFor(() => expect(crewmate.promptCalls).toHaveLength(3));
    expect(crewmate.promptCalls[2]).toBe(first);
    crewmate.finishPrompt();
    await tick();
    expect(tasks.get(taskId)?.status).toBe("active");

    await supervisor.sessions.interruptCrewmate(taskId, "cancel");
    await tick();
  });

  it("still closes a task whose client is missing, which waiting does not fix", async () => {
    const crewmate = fakeCrewmate({ controlProfile: CLAUDE_CONTROL_PROFILE });
    const { supervisor, tasks } = setup(crewmate);
    const { taskId } = await supervisor.intake.commission({
      title: "Inspect the hatch",
      intent: intentOf("inspect the hatch"),
    });
    await vi.waitFor(() => expect(crewmate.promptCalls).toHaveLength(1));

    crewmate.failPrompt("Failed to spawn Claude Code process: spawn /opt/claude ENOENT");
    await tick();

    expect(tasks.get(taskId)?.status).toBe("failed");
  });
});

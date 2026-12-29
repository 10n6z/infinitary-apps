/**
 * INF-21966's approved plan, part filed-list: naming the change a finding came
 * from only lists the task on that change's card. The rule: it never changes
 * what either task waits on, whether it may start, or whether it may close.
 *
 * Bound: every pair of the five states a change and a finding can be in, with
 * the finding filed for the change or already there, and with no wait between
 * them or one in either direction.
 */
import { describe, expect, it } from "vitest";
import { freshDatabase } from "../../../tests/helpers/database";
import type { TaskRecord } from "../storage/taskRecords";
import { type LegacyTaskStatus, seedTask } from "./seedTask";
import { TaskService } from "./taskService";

const STATES: { status: LegacyTaskStatus; startPolicy?: TaskRecord["startPolicy"] }[] = [
  { status: "queued", startPolicy: "on-request" },
  { status: "queued", startPolicy: "when-ready" },
  { status: "idle" },
  { status: "cancelled" },
  { status: "failed" },
];
const WAITS = ["none", "change waits on finding", "finding waits on change"] as const;

describe("naming the change a finding came from", () => {
  it("changes no wait, start or close of either task", () => {
    let cases = 0;
    for (const change of STATES)
      for (const finding of STATES)
        for (const wait of WAITS)
          for (const filed of [true, false]) {
            const tasks = new TaskService({ db: freshDatabase(), strict: true });
            seedTask(tasks, { id: "change", title: "Change", ...change });
            seedTask(tasks, { id: "finding", title: "Finding", ...finding });
            if (wait === "change waits on finding")
              tasks.graph.link("finding", "change", "blocks", "firstmate");
            if (wait === "finding waits on change")
              tasks.graph.link("change", "finding", "blocks", "firstmate");
            const holds = () =>
              ["change", "finding"].map((id) => ({
                waitsOn: tasks.graph.waitingOn(id).map((task) => task.id),
                holdsClose: tasks.graph.holdingClose(id).map((task) => task.id),
                refusesClose: [
                  tasks.graph.closeRefusal(id)?.text,
                  tasks.graph.blockerRefusal(id)?.text,
                ],
                ready: tasks.graph.listReady().some((task) => task.id === id),
                status: tasks.get(id)?.status,
                parent: tasks.get(id)?.parentId,
              }));
            const before = holds();
            const label = `${JSON.stringify({ change, finding, wait, filed })}`;
            expect(tasks.graph.linkFound("finding", "change", filed), label).toBe(true);
            expect(holds(), label).toEqual(before);
            cases += 1;
          }
    expect(cases).toBe(150);
  });
});

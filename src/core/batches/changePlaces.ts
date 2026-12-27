import {
  BATCH_STATUS_WORDS,
  type BatchRecord,
  type BatchStatus,
  pauseAfter,
  waitingUntilWords,
} from "@shared/batches";
import type { BatchesOptions } from "./batches";
import { batchStatus, nextBatchAt, type Standing, standing } from "./line";
import { memberName } from "./merge";

/** Where a change stands in its project's line and open batch, as its own merge and its batch check read it. */
export class ChangePlaces {
  constructor(
    private readonly host: {
      options: Pick<BatchesOptions, "live" | "mergeWait" | "name" | "now" | "repos">;
      record: (repoId: string) => BatchRecord;
    },
  ) {}

  /**
   * What a change's own merge reads of its place; undefined when it has none at that version.
   * A loop's changes are named by key here, so every word built from it names them alike.
   */
  standing(repoId: string, taskId: string, head: string): Standing | undefined {
    const place = standing(
      this.host.record(repoId),
      taskId,
      head,
      (id) => !this.host.options.live(id),
    );
    if (place?.state !== "waiting") return place;
    const name = (id: string) => this.host.options.name?.(id) ?? id;
    if (place.behind) {
      const { taskId: base, via } = place.behind;
      const wait = this.host.options.mergeWait?.(base);
      return {
        ...place,
        behind: {
          taskId: name(base),
          ...(via ? { via: via.map(name) } : {}),
          ...(wait ? { wait } : {}),
        },
      };
    }
    if (!place.loop) return place;
    const { path, returnsTo } = place.loop;
    return {
      ...place,
      loop: { path: path.map(name), ...(returnsTo ? { returnsTo: name(returnsTo) } : {}) },
    };
  }

  /** A change's place as its batch check says it; undefined when it has none at that version. */
  status(repoId: string, taskId: string, head: string): BatchStatus | undefined {
    const place = this.standing(repoId, taskId, head);
    // No batch carries an outside pull request that merges alone, so it has no batch check.
    if (!place || (place.state === "left-out" && place.alone)) return undefined;
    // A loop of waits, or a task out of the line it waits behind, is why it cannot go, ahead
    // of a gap or a pause, which would hide it.
    if (place.state === "waiting" && (place.loop || place.behind)) return batchStatus(place);
    // In line while the project's batch gap runs: it says when the next batch starts.
    const record = this.host.record(repoId);
    const inLine = place.state === "waiting" && place.place === "line";
    const repo = this.host.options.repos.get(repoId);
    // In line while the captain paused new batches, a batch open or not: no time, since none
    // forms until they say.
    if (inLine && pauseAfter(record, repo?.batchAsks))
      return { kind: "waiting", words: BATCH_STATUS_WORDS.paused };
    const next = inLine && !record.open ? nextBatchAt(record, repo?.batchGap) : undefined;
    if (next !== undefined && next > this.host.options.now())
      return { kind: "waiting", words: waitingUntilWords(next, "served"), startsAt: next };
    const status = batchStatus(place);
    // Its batch is ready to merge and waits for a member's answer to the captain's newer words.
    const wait = record.open?.waits?.[0];
    return status.kind === "in-batch" && wait
      ? {
          ...status,
          words: BATCH_STATUS_WORDS.waitsFor(memberName(this.host.options, record, wait.taskId)),
        }
      : status;
  }
}

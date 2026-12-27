import type { TaskRecord } from "../storage/taskRecords";
import type { TaskService } from "../tasks/taskService";
import { resolveCommit } from "../workspace/changeReading";
import { branchFromSource } from "./workShape";

/** The ref that names a source's work here, and its commit unless the ref names none. */
export type SourceCommit = { task: TaskRecord; ref: string; sha: string | null };

/**
 * The commit another task's work is at here, for a start that builds on it.
 * A closed task's retire saves its work on the kept ref, deletes the branch
 * and only then records the copy as removed (`retireClosedCopy`), so in
 * between the record still names a branch that is gone. A read that finds it
 * gone waits for that retire (`retired`) and reads the record again, which
 * then names the kept ref, or refuses since nothing was saved. A ref that
 * still names no commit, such as a branch deleted by hand, has no `sha`.
 */
export async function sourceCommitHere(
  tasks: TaskService,
  retired: (taskId: string) => Promise<void>,
  repoDir: string,
  source: string,
  asking: Pick<TaskRecord, "id" | "repoId">,
): Promise<SourceCommit | { refused: string }> {
  const named = branchFromSource(tasks, source, asking.repoId, asking.id);
  if ("refused" in named) return named;
  const sha = await resolveCommit(repoDir, named.ref);
  if (sha) return { ...named, sha };
  await retired(named.task.id);
  const after = branchFromSource(tasks, source, asking.repoId, asking.id);
  if ("refused" in after) return after;
  return { ...after, sha: await resolveCommit(repoDir, after.ref) };
}

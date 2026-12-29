import type { UnremovedMounts } from "@shared/folderMounts";
import { said } from "@shared/i18n/said";
import { mountsSaid } from "../folderMounts";
import type { TaskService } from "./taskService";

/** What of a task's stays because of its mounts, by the key its note's data keeps. */
const LINES = {
  copyMounts: "recordNoteCopyKeptMounts",
  leftoverMounts: "recordNoteTaskLeftoversMounts",
  cacheMounts: "recordNoteTaskCachesMounts",
} as const;

/**
 * Says on a task's record why something of it stays, once for each reason:
 * every later pass, start and contact with its computer meets it again.
 */
export function noteMounts(
  tasks: Pick<TaskService, "hasNoteWith" | "note">,
  taskId: string,
  what: keyof typeof LINES,
  mounts: UnremovedMounts,
  note: { news: true; feed: true; data: Record<string, unknown> } | { news: false } = {
    news: false,
  },
): void {
  if (tasks.hasNoteWith(taskId, what, mounts)) return;
  tasks.note(taskId, said(LINES[what], { why: mountsSaid(mounts) }), {
    ...note,
    data: { ...("data" in note ? note.data : {}), [what]: mounts },
  });
}

import { CardStore } from "../../../src/core/storage/cardStore";
import { openDatabase } from "../../../src/core/storage/db";
import { seedTask } from "../../../src/core/tasks/seedTask";
import { TaskService } from "../../../src/core/tasks/taskService";
import type { HomeRead } from "../browserFreshHome";

const CARD_ID = "card-footer-whole-words-1";

/** The card's thread, which the window reads when the card shows. */
export const asked: HomeRead[] = [["inf:cards:thread", [CARD_ID]]];

/** What the card-footer-whole-words test's story reads back. */
type Words = { title: string; long: string; short: string; recommended: string };

/**
 * A crewmate's decision whose three choices pair one long label with two
 * short ones, as the reproduction of outside issue #911 drew them.
 */
export default function seed(userDataDir: string, words: Words): void {
  const db = openDatabase(userDataDir);
  try {
    const tasks = new TaskService({ db, strict: true });
    const task = seedTask(tasks, {
      id: "footer-whole-words",
      title: "Flaky queue test",
      status: "queued",
      startPolicy: "on-request",
    });
    new CardStore(db).upsert({
      id: CARD_ID,
      taskId: task.id,
      author: "crewmate",
      priority: 15,
      title: words.title,
      meta: "Flaky queue test",
      body: "<p>The queue test fails about once in forty runs. Three ways remain to steady it.</p>",
      status: "ready",
      createdAt: Date.now(),
      actions: [
        { id: "mock", label: words.long, variant: "secondary" },
        { id: "later", label: words.short, variant: "secondary" },
        { id: "await", label: words.recommended, variant: "primary", default: true },
      ],
    });
  } finally {
    db.close();
  }
}

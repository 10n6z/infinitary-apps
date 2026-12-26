import { describe, expect, it } from "vitest";
import { fakeClockEachTest, setup } from "../../../tests/helpers/firstmateHarness";
import { pickFrom, seededRandom } from "../../../tests/helpers/seededRandom";
import { handOverTitle } from "./handOver";
import { piToolsOf } from "./toolSpec";

/**
 * Intent: INF-16001's approved plan, part one-call-handover (INF-18950): the
 * first mate starts one plain fix in one call, so "the app fills the
 * captain's words from the ask the call names, whole and unchanged", and "a
 * title over 64 characters is cut by the app at a word rather than refused".
 * Both rules are checked over seeded random messages and titles, through the
 * first mate's own tools and the task record they write.
 */

fakeClockEachTest();

const SEED = 18950;
const MESSAGES = 120;
const TITLES = 2_000;

/** Pieces of the messages people send: reports, code, quotes, other scripts, blank lines and flags. */
const PIECES = [
  "# approx raises OverflowError for large ints",
  "the export button does nothing when i click it twice",
  "```python\nassert 10**400 == approx(10**400, abs=1)\n```",
  "  keep the two leading spaces",
  "Expected `[agent_01]`, got \"[]\"; see 'main.ts' & <Header/>",
  "$HOME/.config --force `rm` $(date) \\n %s {{tool:emit_card}}",
  "日本語のタイトルが途中で切れる",
  "👩‍🚀 crashes, résumé.pdf too",
  "\n\n",
  "\tfunc main() {\r\n\t}",
  "spawn_crewmate and tasks by key are only words here",
];

type Ran = { content: { text?: string }[] };
type Tool = {
  name: string;
  execute: (id: string, params: unknown, ...rest: unknown[]) => Promise<Ran>;
};

async function seat() {
  const h = setup();
  await h.agent.converse("hello");
  const tools = piToolsOf(h.specs[0]?.tools ?? []) as unknown as Tool[];
  let call = 0;
  return {
    ...h,
    /** One captain message, as the first mate's open_asks names it. */
    says: async (text: string) => {
      await h.agent.converse(text);
      const ask = h.tasks.capture.listOpenAsks().at(-1);
      if (!ask) throw new Error("The message opened no ask");
      return ask.id;
    },
    /** One work call, and the words and title its new task keeps. */
    files: async (tool: string, params: Record<string, unknown>) => {
      const known = new Set(h.tasks.list().map((task) => task.id));
      const ran = await tools.find(({ name }) => name === tool)?.execute(`c${call++}`, params);
      const filed = h.tasks.list().find((task) => !known.has(task.id) && task.kind === "work");
      if (!filed) throw new Error(`${tool} filed nothing: ${ran?.content[0]?.text}`);
      return {
        id: filed.id,
        title: filed.title,
        words: h.tasks.get(filed.id)?.intent?.userWords,
        answer: ran?.content[0]?.text ?? "",
      };
    },
  };
}

describe("work handed over with no words of its own", () => {
  it("keeps every message the call names whole and unchanged, in the order named", async () => {
    const next = seededRandom(SEED);
    const h = await seat();
    for (let round = 0; round < MESSAGES; round++) {
      const sent: { id: string; text: string }[] = [];
      const count = next() < 0.75 ? 1 : 2;
      for (let n = 0; n < count; n++) {
        const parts = Array.from({ length: 1 + Math.floor(next() * 6) }, () =>
          pickFrom(next, PIECES),
        );
        // A message is sent with no blank edge, as the composer sends it.
        const text = `${round}.${n} ${parts.join(pickFrom(next, ["\n", " ", "\n\n"]))}`.trim();
        sent.push({ id: await h.says(text), text });
      }
      const named = next() < 0.5 ? sent : [...sent].reverse();
      const filed = await h.files(pickFrom(next, ["create_task", "spawn_crewmate"]), {
        title: `Fix ${round}`,
        goal: "The fault the message describes is gone",
        ask_id: count === 1 ? sent[0]?.id : named.map(({ id }) => id),
      });
      expect(filed.words, `round ${round}`).toBe(named.map(({ text }) => text).join("\n\n"));
    }
  }, 60_000);

  it.each(["create_task", "spawn_crewmate"])(
    "leaves %s's own words, empty words and steps as the call gave them",
    async (tool) => {
      const h = await seat();
      const ask_id = await h.says("fix the export, and later look at the import");
      const call = { title: "Fix the export", goal: "The export works", ask_id };
      const whole = await h.files(tool, call);
      expect(whole.words).toBe("fix the export, and later look at the import");
      expect(whole.answer).toContain("It carries the captain's whole message as their words.");
      const part = await h.files(tool, { ...call, title: "A", user_words: "fix the export" });
      expect(part.words).toBe("fix the export");
      expect((await h.files(tool, { ...call, title: "B", user_words: "" })).words).toBe("");
      // A step says in its brief that the captain gave it no words (INF-1939 friction 5).
      expect((await h.files(tool, { ...call, title: "C", parent: whole.id })).words).toBe("");
      expect((await h.files(tool, { ...call, title: "D", blocked_by: [whole.id] })).words).toBe("");
      const { ask_id: _, ...unnamed } = call;
      const loose = await h.files(tool, { ...unnamed, title: "E" });
      expect(loose.words).toBe("");
      expect(loose.answer).not.toContain("whole message");
    },
  );
});

const WORDS = [
  "Fix",
  "the",
  "approx",
  "OverflowError,",
  "résumé",
  "日本語",
  "—",
  "👩‍🚀",
  "a",
  "x".repeat(40),
];

describe("a title the first mate gives new work", () => {
  it("is kept whole within 64 characters, and past them ends after a whole word", () => {
    const next = seededRandom(SEED);
    let cut = 0;
    for (let round = 0; round < TITLES; round++) {
      const words = Array.from({ length: 1 + Math.floor(next() * 16) }, () =>
        pickFrom(next, WORDS),
      );
      const title = words.join(" ");
      const saved = handOverTitle(title);
      expect(saved.length, title).toBeLessThanOrEqual(64);
      if (title.length <= 64) {
        expect(saved).toBe(title);
        continue;
      }
      cut++;
      expect(saved.endsWith("…"), saved).toBe(true);
      const kept = saved.slice(0, -1);
      // What follows the cut is a space, or punctuation the cut dropped before one.
      expect(title.startsWith(kept), title).toBe(true);
      expect(title.slice(kept.length), title).toMatch(/^[,—\s]*\s/u);
      // No further whole word would have fitted.
      const nextWord = title.slice(kept.length).match(/^[,—\s]*\s\S+/u)?.[0] ?? "";
      expect(`${kept}${nextWord}…`.replace(/[,—\s]+…$/u, "").length, title).toBeGreaterThanOrEqual(
        63,
      );
    }
    expect(cut).toBeGreaterThan(500);
  });

  it.each(["create_task", "spawn_crewmate"])("is cut by %s, never refused", async (tool) => {
    const h = await seat();
    const ask_id = await h.says("approx raises OverflowError for large ints");
    const filed = await h.files(tool, {
      // 73 characters; the 64-character room ends inside "tolerance".
      title: "Make pytest.approx compare large integers with an absolute tolerance safely",
      goal: "approx compares large ints",
      ask_id,
    });
    expect(filed.title).toBe("Make pytest.approx compare large integers with an absolute…");
    expect(filed.answer).toContain(filed.title);
  });
});

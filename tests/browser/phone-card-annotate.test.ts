import { beforeEach, expect, test } from "vitest";
import { commands } from "vitest/browser";
import { type CardNote, cardNoteSchema } from "../../src/shared/cardNotes";
import { withNoteWhere } from "../../src/shared/cardNoteWhere";
import { SETTLE_FACTS_OPEN } from "../../src/shared/cards";

/**
 * Intent: the captain, on the iPhone app: "selecting some text in a card and then press annotate no longer works -
 * doesn't do anything" (INF-19245). The phone's menu offers Annotate on any selected words, so any words selected in a
 * card, but those in a field the person types in, open a note holding exactly them. The phone's own card page
 * (`cardHost.ts`) mounts each body in this page beside a stand-in for the phone's native code, and each case selects
 * words in the drawn frame and asks as the menu does.
 */

/** The reported card's shape: a lead, a boxed panel of rows, an old and new wording, a list in a fold and the fact strip. */
const BODY =
  "<p>You asked to move intake to GitHub sooner. <strong>I recommend letting it read now.</strong></p>\n" +
  '<div class="inf-panel"><div class="inf-row"><span><strong>Older items waiting to be read</strong><br>' +
  '<span class="inf-muted">In nine reading tasks</span></span><span class="inf-mono">116</span></div>' +
  '<div class="inf-row"><span><strong>Issues handed over today</strong></span><span class="inf-mono">11</span></div></div>' +
  "Words in no element <em>at all</em>\n" +
  "<style>.quiet { color: var(--fg-2) }</style><script>globalThis.harbour = 'never read';</script>" +
  "<div>A block of words <p>with a paragraph in it</p> and words after it</div>" +
  "<table><tbody><tr><td>Unit tests</td><td>Passed</td></tr></tbody></table>" +
  "<fieldset><legend>Start the reads?</legend><label><input type='radio' name='start' value='now'> Start now</label></fieldset>" +
  "<details open><summary>How this fits</summary><ul><li>Your four-task limit stays.</li></ul></details>" +
  `${SETTLE_FACTS_OPEN}<span>Checks passed</span></div>`;

const FRAME = { title: "Card body" };

let notes: CardNote[];
let drawn: boolean;

async function open(body: string): Promise<void> {
  await window.phoneCard.mount({
    body,
    theme: "light",
    fill: [],
    readOnly: false,
    actions: ["a"],
    width: "regular",
  });
  await expect
    .poll(() => commands.evaluateInFrame(FRAME, (() => document.readyState).toString()))
    .toBe("complete");
  await expect.poll(() => drawn).toBe(true);
  window.phoneCard.annotate({ mode: false, queued: [] });
}

/** Selects in the drawn body with `select`, asks for Annotate, and reads the words selected and the note that came. */
async function annotate(select: string, argument?: unknown): Promise<string> {
  notes = [];
  const words = (await commands.evaluateInFrame(FRAME, select, argument)) as string;
  window.phoneCard.annotateSelection();
  return words;
}

/** The runs of words a person can select, numbered in document order. */
const RUNS = `
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), runs = [];
  let node;
  while ((node = walk.nextNode()))
    if (node.data.trim() && !node.parentElement.closest("script,style")) runs.push(node);`;

beforeEach(async () => {
  notes = [];
  drawn = false;
  document.body.replaceChildren();
  window.webkit = {
    messageHandlers: {
      cardHost: {
        postMessage: async (message) => {
          const { type, note } = message as { type: string; note?: unknown };
          if (type === "drawn") drawn = true;
          if (type === "annotate") notes.push(cardNoteSchema.parse(note));
          return null;
        },
      },
    },
  };
  await import("../../ios/Infinitary/CardRuntime/cardHost");
});

test("words selected from any run of words to any later one open a note holding exactly them, which the host finds again", async () => {
  await open(BODY);
  const count = (await commands.evaluateInFrame(
    FRAME,
    `() => {${RUNS} return runs.length; }`,
  )) as number;
  // Every run the body above writes, so a run the page stops drawing cannot leave the loop unseen.
  expect(count).toBe(19);
  const wrong: string[] = [];
  for (let from = 0; from < count; from++)
    for (let to = from; to < count; to++) {
      const words = await annotate(
        `([from, to]) => {${RUNS}
          const first = runs[from], last = runs[to], range = document.createRange();
          range.setStart(first, first.data.search(/\\S/));
          range.setEnd(last, last.data.trimEnd().length);
          getSelection().removeAllRanges(); getSelection().addRange(range);
          return runs.slice(from, to + 1).map((run) => run === first || run === last
            ? run.data.slice(run === first ? range.startOffset : 0, run === last ? range.endOffset : undefined)
            : run.data).join("");
        }`,
        [from, to],
      );
      await expect.poll(() => notes.length, { message: `runs ${from} to ${to}` }).toBe(1);
      const [note] = withNoteWhere({ body: BODY }, notes);
      const bare = (text: string) => text.replace(/\s+/g, "");
      const found = note?.where?.found !== false;
      if (!note || !found || bare(note.excerpt) !== bare(words).slice(0, bare(note.excerpt).length))
        wrong.push(`${from} to ${to}: ${JSON.stringify(note)} for ${words}`);
      else if (bare(words).length <= 200 && bare(note.excerpt) !== bare(words))
        wrong.push(`${from} to ${to}: cut short ${JSON.stringify(note)} for ${words}`);
    }
  expect(wrong).toEqual([]);
});

test("three presses on a paragraph above a boxed row note that paragraph alone, and Select all notes the card's words", async () => {
  await open(BODY);
  await commands.evaluateInFrame(
    FRAME,
    (() => {
      const range = document.createRange();
      range.setStart(document.querySelector("p")?.firstChild as Node, 0);
      // Where WebKit ends three presses on this paragraph: at the start of the next block, taking none of its words.
      range.setEnd(document.querySelector(".inf-row span") as Node, 0);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
    }).toString(),
  );
  window.phoneCard.annotateSelection();
  await expect.poll(() => notes.length).toBe(1);
  expect(notes[0]?.excerpt).toBe(
    "You asked to move intake to GitHub sooner. I recommend letting it read now.",
  );
  expect(notes[0]?.span?.endPart).toBeUndefined();

  await annotate("() => { getSelection().selectAllChildren(document.body); return ''; }");
  await expect.poll(() => notes.length).toBe(1);
  expect(notes[0]?.excerpt).toMatch(/^You asked to move intake to GitHub sooner\./);
  expect(notes[0]?.excerpt).not.toContain("never read");
});

test("a queued note on a boxed row's words marks those words, and still finds them once the card is revised elsewhere", async () => {
  await open(BODY);
  await annotate(
    "() => { getSelection().selectAllChildren(document.querySelector('.inf-row strong')); return ''; }",
  );
  await expect.poll(() => notes.length).toBe(1);
  const queued = notes;
  const marked = () =>
    commands.evaluateInFrame(
      FRAME,
      "() => [...(CSS.highlights.get('inf-point-queued') ?? [])].map(String)",
    );
  window.phoneCard.annotate({ mode: false, queued });
  await expect.poll(marked).toEqual(["Older items waiting to be read"]);

  drawn = false;
  await open(BODY.replace("You asked to move", "On Friday you asked to move"));
  window.phoneCard.annotate({ mode: false, queued });
  await expect.poll(marked).toEqual(["Older items waiting to be read"]);
});

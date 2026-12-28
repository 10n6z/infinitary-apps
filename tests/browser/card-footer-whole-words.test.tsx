import { SMALLEST_WINDOW } from "@shared/smallestWindow";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { fakeBridge } from "./bridge";
import { seededHome } from "./freshHome";
import { inShown, stageAtRest } from "./stack";
import { APP_WINDOW, openWindow } from "./window";

/**
 * A card's footer breaks its button labels only between words (design
 * skill ResponseCard footer rule). Found reproducing outside issue #911:
 * beside a long action label the short Not now drew as "Not / no / w" in
 * Infinitary's own font, and with a wider app font the default drew as
 * "Awai / t / the / queu / e".
 */

const WORDS = {
  title: "Steady the flaky queue test",
  long: "Mock the clock while preserving every queued write in its original execution order",
  short: "Not now",
  recommended: "Await the queue",
};

/** A face wider than Infinitary's own, as a person may choose for the app font. */
const WIDE_FONT = "monospace";

/** Each footer label's words that the button drew across more than one line. */
function brokenWords(): string[] {
  const actions = inShown("[data-card-actions]");
  const broken: string[] = [];
  for (const button of actions.querySelectorAll("button")) {
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest('[aria-hidden="true"]')) continue;
      const text = node.textContent ?? "";
      for (const word of text.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (tops.size > 1) broken.push(word[0]);
      }
    }
  }
  return broken;
}

/** Footer buttons drawn past the footer's own edges. */
function spilled(): string[] {
  const actions = inShown("[data-card-actions]");
  const room = actions.getBoundingClientRect();
  return [...actions.querySelectorAll("button")]
    .filter((button) => {
      const drawn = button.getBoundingClientRect();
      return drawn.left < room.left - 0.5 || drawn.right > room.right + 0.5;
    })
    .map((button) => button.textContent ?? "");
}

test("beside a long action label the footer breaks labels only between words, in Infinitary's own font and a wide one", async () => {
  const bridge = fakeBridge(await seededHome(WORDS));
  bridge.answer("inf:cards:seen-update", { ok: true });
  await page.viewport(APP_WINDOW.width, APP_WINDOW.height);
  await openWindow(bridge);
  await expect.element(page.getByRole("region", { name: WORDS.title, exact: true })).toBeVisible();

  for (const font of ["own", WIDE_FONT]) {
    if (font === "own") document.documentElement.style.removeProperty("--font-ui");
    else document.documentElement.style.setProperty("--font-ui", font);
    for (const size of [APP_WINDOW, SMALLEST_WINDOW]) {
      await page.viewport(size.width, size.height);
      await document.fonts.ready;
      await stageAtRest();
      const where = `${font} font at ${size.width} by ${size.height}`;
      expect(brokenWords(), `words broken mid-word, ${where}`).toEqual([]);
      expect(spilled(), `buttons past the footer, ${where}`).toEqual([]);
    }
  }
  document.documentElement.style.removeProperty("--font-ui");
  expect([...new Set(bridge.unanswered)]).toEqual([]);
});

import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClipboardForms } from "../pageProtocol";
import { type ClipboardPage, ownClipboard } from "./ownClipboard";

/**
 * docs/task-browser.md, "A Chrome with its own clipboard": a page's copy
 * reaches the computer's clipboard before the host counts it as done, and
 * nothing of the person's clipboard stays in Chrome. Chrome's clipboard here
 * is a stand-in the host's own scripts run against;
 * `chromeEngine.linuxDesktop.integration.test.ts` drives the real one.
 */

const NOTHING: ClipboardForms = { text: "", html: "", png: "" };
const TICKET: ClipboardForms = { text: "Gate 14", html: "<b>Gate 14</b>", png: "" };

afterEach(() => vi.useRealTimers());

/** One Chrome's clipboard, the computer's, and the pages the host opened to carry between them. */
function clipboards(onComputer: ClipboardForms) {
  let forms: Record<string, Blob> = {};
  const computer = { held: { ...onComputer } };
  const pages: { answers: boolean; closed: boolean }[] = [];
  let answers = true;
  const navigator = {
    clipboard: {
      write: async ([item]: { forms: Record<string, Blob> }[]) => {
        forms = item?.forms ?? {};
      },
      read: async () => [
        { types: Object.keys(forms), getType: async (type: string) => forms[type] },
      ],
    },
  };
  class ClipboardItem {
    constructor(readonly forms: Record<string, Blob>) {}
  }
  const open = async (): Promise<ClipboardPage> => {
    const page = { answers, closed: false };
    pages.push(page);
    return {
      send: async <T>(_method: string, params?: Record<string, unknown>) => {
        if (!page.answers) return new Promise<T>(() => undefined);
        const run = new Function("navigator", "ClipboardItem", `return ${params?.expression}`);
        return { result: { value: await run(navigator, ClipboardItem) } } as T;
      },
      close: () => {
        page.closed = true;
      },
    };
  };
  return {
    computer,
    pages,
    own: ownClipboard(
      {
        read: () => ({ ...computer.held }),
        write: (written) => {
          computer.held = { ...written };
        },
      },
      open,
    ),
    copy: (text: string) => {
      forms = { "text/plain": new Blob([text]) };
    },
    inChrome: async () => (await forms["text/plain"]?.text()) ?? "",
    /** Every page stops answering, as a crashed one does; `later` ones answer or not. */
    crash: (later: boolean) => {
      for (const page of pages) page.answers = false;
      answers = later;
    },
  };
}

describe("a page's copy around a clipboard read the captain allowed", () => {
  it.each(["before", "during", "after"] as const)(
    "reaches the computer's clipboard when Chrome tells of it %s the read's loan",
    async (told) => {
      const { own, computer, copy, inChrome } = clipboards(TICKET);
      let collected = Promise.resolve();
      if (told === "before") {
        copy("Gate 15");
        collected = own.collect();
      }
      let read = "";
      await own.lend(async () => {
        read = await inChrome();
        if (told !== "before") copy("Gate 15");
        if (told === "during") {
          await own.collect();
          // The host counts it as done here, while the page still has the clipboard.
          expect(computer.held.text).toBe("Gate 15");
        }
      });
      if (told === "after") collected = own.collect();
      await collected;
      expect(read).toBe(told === "before" ? "Gate 15" : "Gate 14");
      expect(computer.held).toEqual({ ...NOTHING, text: "Gate 15" });
      expect(await inChrome()).toBe("");
    },
  );

  it("leaves the computer's clipboard as it was when the page only read", async () => {
    const { own, computer, inChrome } = clipboards(TICKET);
    await own.lend(async () => {
      // A copy told that put no words, such as a site's own, takes nothing the host lent.
      await own.collect();
      expect(await inChrome()).toBe("Gate 14");
    });
    expect(computer.held).toEqual(TICKET);
    expect(await inChrome()).toBe("");
  });
});

describe("a clipboard page that stops answering", () => {
  it("never holds the captain's paste for good, and is closed for a new one", async () => {
    vi.useFakeTimers();
    const { own, pages, crash, inChrome } = clipboards(TICKET);
    await own.lend(async () => undefined);
    crash(true);
    let pasted = "";
    const paste = async (): Promise<void> => {
      pasted = await inChrome();
    };
    const lost = own.lend(paste);
    await vi.advanceTimersByTimeAsync(10_000);
    await lost;
    expect(pages.map((page) => page.closed)).toEqual([true]);
    await own.lend(paste);
    expect(pasted).toBe("Gate 14");
    expect(pages.map((page) => page.closed)).toEqual([true, false]);
  });

  it("lets the captain's paste reach the page when no page of the engine's answers at all", async () => {
    vi.useFakeTimers();
    const { own, crash } = clipboards(TICKET);
    crash(false);
    const paste = vi.fn(async () => undefined);
    const done = own.lend(paste);
    await vi.advanceTimersByTimeAsync(30_000);
    await done;
    expect(paste).toHaveBeenCalledOnce();
  });
});

import type { ClipboardForms, ComputerClipboard, OwnClipboard } from "../pageProtocol";

/**
 * A copy's words reach Chrome's clipboard a moment before or after the host
 * hears of the copy, on another channel. One that brings nothing by then, such
 * as a site writing no words, moves nothing, and words nobody told of by then
 * are no copy the person asked for.
 */
const TOLD_MS = 500;
/** The longest a page has the clipboard: a paste its page stopped, on a dialog it raised, has read it by then. */
const LENT_MS = 1_000;
/**
 * The longest one use of the clipboard page may take, its opening included. A
 * page that crashed never answers, and the captain's next key waits behind it.
 */
const ANSWER_MS = 5_000;

/**
 * The page the engine reads and writes Chrome's own clipboard through, at an
 * address of a name that exists nowhere (RFC 6761): a page may use the
 * clipboard only on https, and the engine answers this address itself.
 */
export const CLIPBOARD_SITE = "https://clipboard.invalid";

/** The clipboard page, by its own session, until it is closed. */
export type ClipboardPage = {
  send: <T = Record<string, unknown>>(
    method: string,
    params?: Record<string, unknown>,
  ) => Promise<T>;
  close: () => void;
};

const EMPTY: ClipboardForms = { text: "", html: "", png: "" };

const same = (a: ClipboardForms, b: ClipboardForms): boolean =>
  a.text === b.text && a.html === b.html && a.png === b.png;

/** Runs in the clipboard page: replaces all Chrome's clipboard holds. */
const PUT = `async ({ text, html, png }) => {
  const forms = { "text/plain": new Blob([text], { type: "text/plain" }) };
  if (html) forms["text/html"] = new Blob([html], { type: "text/html" });
  if (png) forms["image/png"] = new Blob([Uint8Array.from(atob(png), (each) => each.charCodeAt(0))], { type: "image/png" });
  await navigator.clipboard.write([new ClipboardItem(forms)]);
}`;

/** Runs in the clipboard page: every form Chrome's clipboard holds. */
const TAKE = `async () => {
  const held = { text: "", html: "", png: "" };
  for (const item of await navigator.clipboard.read({ unsanitized: ["text/html"] })) {
    const read = async (type) => (item.types.includes(type) ? item.getType(type) : undefined);
    held.text = (await (await read("text/plain"))?.text()) ?? "";
    held.html = (await (await read("text/html"))?.text()) ?? "";
    const png = await read("image/png");
    if (png) held.png = btoa(Array.from(new Uint8Array(await png.arrayBuffer()), (byte) => String.fromCharCode(byte)).join(""));
  }
  return held;
}`;

/** Runs in the clipboard page: fills Chrome's clipboard, and answers what it then holds, whose HTML and picture Chrome may write in its own way. */
// i18n-exempt: a script the page runs, never words shown to a person
const FILL = `async (forms) => { await (${PUT})(forms); return (${TAKE})(); }`;

/**
 * Runs in the clipboard page: takes a page's copy out of Chrome's clipboard,
 * unless it holds nothing or only what the host left there. Read and emptied
 * in one go, since a second copy landing between two asks would be emptied unread.
 */
// i18n-exempt: a script the page runs, never words shown to a person
const MOVE = `async (left) => {
  const held = await (${TAKE})();
  const only = (forms) => ["text", "html", "png"].every((form) => held[form] === forms[form]);
  if (only(left) || only({ text: "", html: "", png: "" })) return null;
  await (${PUT})({ text: "", html: "", png: "" });
  return held;
}`;

/**
 * The clipboard of a Chrome with no window on the desktop, which lives in
 * that Chrome alone (docs/task-browser.md, "Installed browser
 * engines"). It stays empty but while a page pastes from it or a page's
 * copy waits to leave it, so nothing of the computer's clipboard rests where
 * a site or a crewmate could read it later, and whatever it holds that the
 * host did not put there is a page's copy.
 */
export function ownClipboard(
  computer: Pick<ComputerClipboard, "read" | "write">,
  open: () => Promise<ClipboardPage>,
): OwnClipboard {
  let page: Promise<ClipboardPage> | undefined;
  /** What the host itself left in Chrome's clipboard; unknown once a filling failed. */
  let put: ClipboardForms | undefined = EMPTY;
  const collecting = new Set<Promise<void>>();
  const queue = () => {
    let last: Promise<unknown> = Promise.resolve();
    return <T>(use: () => Promise<T>): Promise<T> => {
      const turn = last.then(use);
      last = turn.catch(() => undefined);
      return turn;
    };
  };
  // One loan at a time: every browser of this Chrome shares the clipboard.
  const loan = queue();
  // A copy leaves in the middle of a loan, so what it reads and empties runs whole between the loan's own steps.
  const step = queue();
  const ask = async <T>(script: string, sent?: ClipboardForms): Promise<T> => {
    page ??= open();
    const used = page;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("clipboard page timeout")), ANSWER_MS);
    });
    try {
      const answered = used.then((opened) =>
        opened.send<{
          result?: { value?: T };
          exceptionDetails?: { exception?: { description?: string } };
        }>("Runtime.evaluate", {
          expression: `(${script})(${sent ? JSON.stringify(sent) : ""})`,
          awaitPromise: true,
          returnByValue: true,
          userGesture: true,
        }),
      );
      const answer = await Promise.race([answered, late]);
      if (answer.exceptionDetails) {
        throw new Error(answer.exceptionDetails.exception?.description ?? "clipboard page failed");
      }
      return answer.result?.value as T;
    } catch (error) {
      // The next use opens a new page; this one goes, even if it only opens later.
      page = undefined;
      void used.then(
        (opened) => opened.close(),
        () => undefined,
      );
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
  // Asked again once, of a new page: a page that crashed while idle loses no copy and leaves no words behind.
  const call = <T>(script: string, sent?: ClipboardForms): Promise<T> =>
    ask<T>(script, sent).catch(() => ask<T>(script, sent));
  const empty = async (): Promise<void> => {
    await call(PUT, EMPTY);
    put = EMPTY;
  };
  /** Whether Chrome holds a page's copy, which is anything the host did not put there. */
  const copied = async (): Promise<boolean> => {
    if (!put) return false;
    const held = await call<ClipboardForms>(TAKE);
    return !same(held, EMPTY) && !same(held, put);
  };
  const move = async (): Promise<boolean> => {
    if (!put) await empty();
    const copy = await call<ClipboardForms | null>(MOVE, put);
    if (!copy) return false;
    put = EMPTY;
    computer.write(copy);
    return true;
  };
  const during = async (ms: number, use: () => Promise<boolean>): Promise<void> => {
    const until = Date.now() + ms;
    while ((await use()) && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  /**
   * Before the host writes over Chrome's clipboard, a copy in it leaves once
   * the host is told of it. One nobody tells of, such as an old one, stays to
   * be written over: moved, it would replace what the person copied since.
   */
  const settled = () => during(TOLD_MS, () => step(copied));
  return {
    lend: (use) =>
      loan(async () => {
        // A paste right after a copy pastes that copy.
        await Promise.all(collecting);
        try {
          await settled();
          await step(async () => {
            const lent = computer.read();
            put = undefined;
            put = await call<ClipboardForms>(FILL, lent);
          });
        } catch {
          // The page reads nothing of the computer's.
        }
        await Promise.race([
          use().catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, LENT_MS)),
        ]);
        if (put && same(put, EMPTY)) return;
        await settled().catch(() => undefined);
        await step(empty).catch(() => undefined);
      }),
    collect: () => {
      const moved = during(TOLD_MS, async () => !(await step(move))).catch(() => undefined);
      collecting.add(moved);
      return moved.finally(() => collecting.delete(moved));
    },
  };
}

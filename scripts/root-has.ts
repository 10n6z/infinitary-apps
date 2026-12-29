/**
 * No style asks the whole page (docs/renderer.md, "Styles that follow a
 * state"): a selector that hangs :has() on html or :root makes the browser
 * search the page, and work out styles again, each time anything on it
 * changes, for as long as the window is open. A part that follows a state
 * wears its own mark instead, which its component sets.
 *
 * This reads every stylesheet of the window and the app's own panels and
 * refuses such a selector unless `KEPT` lists it.
 *
 *   node scripts/root-has.ts   exits 1 naming each such selector
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOTS = ["src/renderer/src/", "src/panels/"];

const STYLES = "src/renderer/src/design/styles.css";
const rail = (side: string) =>
  `html:has([data-rail="${side}"] > [data-side-panel]:not([data-side-panel-off-rail]):is(:not([data-side-panel-collapsed], [hidden]), [data-side-panel-held]))`;

/**
 * The selectors kept, as `file: selector`. Taking the three side panel rules
 * out left a typed letter's time as it was; the Settings rule is not measured.
 * The list only shrinks.
 */
export const KEPT: readonly string[] = [
  `${STYLES}: html[data-window-material="translucent"]:has([data-screen-label="Settings"]) body`,
  `${STYLES}: ${rail("left")}`,
  `${STYLES}: html:has([data-rail="left"] > [data-create-panel-slot]:not([hidden]))`,
  `${STYLES}: ${rail("right")}`,
];

/** Comments and quoted text blanked, each character kept in its place, so brackets inside them count for nothing. */
function blanked(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, (text) =>
    text.replace(/[^\n]/g, " "),
  );
}

/** Where `separator` splits a selector outside its own brackets, as [start, end) spans. */
function spans(text: string, separator: RegExp): [number, number][] {
  const found: [number, number][] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at] ?? "";
    if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (depth === 0 && separator.test(char)) {
      found.push([start, at]);
      start = at + 1;
    }
  }
  found.push([start, text.length]);
  return found.filter(([from, to]) => text.slice(from, to).trim() !== "");
}

const ROOT_ELEMENT = /^html(?![\w-])|:root(?![\w-])|:(?:is|where)\(\s*(?:html|:root)\s*[,)]/i;

/** The parts of one selector between its combinators, and whether each stands for the page's root element. */
function parts(selector: string, parentIsRoot: boolean) {
  return spans(selector, /[\s>+~]/).map(([from, to]) => {
    const part = selector.slice(from, to);
    return { part, root: ROOT_ELEMENT.test(part) || (parentIsRoot && part.includes("&")) };
  });
}

const oneLine = (selector: string) =>
  selector.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\s+/g, " ").replace(/([([])\s+/g, "$1").replace(/\s+([)\]])/g, "$1").trim();

/** Each selector of a stylesheet that hangs :has() on the page's root element, with its line. */
export function rootHasSelectors(css: string): { line: number; selector: string }[] {
  const code = blanked(css);
  const found: { line: number; selector: string }[] = [];
  /** For each open block, whether its rule stands for the root element, which a nested & then does too. */
  const open: boolean[] = [];
  let from = 0;
  for (let at = 0; at < code.length; at++) {
    const char = code[at];
    if (char === "}") {
      open.pop();
      from = at + 1;
    } else if (char === ";") from = at + 1;
    else if (char === "{") {
      const parentIsRoot = open.at(-1) ?? false;
      const prelude = code.slice(from, at);
      if (prelude.trim().startsWith("@")) open.push(parentIsRoot);
      else {
        let isRoot = false;
        for (const [start, end] of spans(prelude, /,/)) {
          const read = parts(prelude.slice(start, end), parentIsRoot);
          isRoot ||= read.at(-1)?.root ?? false;
          if (!read.some(({ part, root }) => root && /:has\(/i.test(part))) continue;
          const lead = prelude.slice(start, end).search(/\S/);
          found.push({
            line: code.slice(0, from + start + lead).split("\n").length,
            selector: oneLine(css.slice(from + start, from + end)),
          });
        }
        open.push(isRoot);
      }
      from = at + 1;
    }
  }
  return found;
}

export function rootHasProblems(files: Record<string, string>, kept = KEPT): string[] {
  const problems: string[] = [];
  const unused = new Set(kept);
  for (const [path, css] of Object.entries(files)) {
    if (!ROOTS.some((root) => path.startsWith(root)) || !path.endsWith(".css")) continue;
    for (const { line, selector } of rootHasSelectors(css)) {
      if (kept.includes(`${path}: ${selector}`)) unused.delete(`${path}: ${selector}`);
      else
        problems.push(
          `${path}:${line}: ${selector} searches the whole page at every change to it; mark the thing itself, with an attribute its component sets, and style from that mark (docs/renderer.md, "Styles that follow a state")`,
        );
    }
  }
  for (const entry of unused) problems.push(`scripts/root-has.ts: KEPT lists ${entry}, which is gone; remove it`);
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", ...ROOTS], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\n")
    .filter((path) => path.endsWith(".css"));
  const files: Record<string, string> = {};
  for (const path of new Set(paths)) {
    try {
      files[path] = readFileSync(path, "utf8");
    } catch {}
  }
  const problems = rootHasProblems(files);
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  }
}

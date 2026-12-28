import { appendFileSync, existsSync, readdirSync } from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";

Error.stackTraceLimit = 40;
const real = createRequire(import.meta.url)("node:fs");
const append = appendFileSync;
const NAMES =
  "mkdirSync writeFileSync appendFileSync renameSync openSync copyFileSync cpSync symlinkSync mkdtempSync createWriteStream mkdir writeFile appendFile rename open copyFile cp symlink mkdtemp".split(
    " ",
  );
let t0 = performance.now();
let phase = "running";
let home = "";
let watching = false;

export const say = (line: string) => {
  const text = `LATE ${Math.round(performance.now() - t0)}ms [${phase}] ${line}`;
  if (process.env.LATE_LOG) append(process.env.LATE_LOG, `${text}\n`);
  console.error(text);
};
export const setPhase = (next: string) => {
  if (next === "jumped") t0 = performance.now();
  phase = next;
  say("phase");
};
const stack = () =>
  (new Error().stack ?? "")
    .split("\n")
    .slice(3)
    .filter((l) => !/zzLateWrites|node:internal|vitest/.test(l))
    .slice(0, 14)
    .map((l) => l.replace(/^.*\/(src|node_modules|tests)\//, "$1/").trim())
    .join(" < ");
/** Names every call that writes under the home once the core is told to stop. */
export function watchWrites(next: string) {
  home = next;
  if (watching) return;
  watching = true;
  for (const [owner, prefix] of [
    [real, ""],
    [real.promises, "promises."],
  ] as const)
    for (const name of NAMES) {
      const was = owner[name];
      if (typeof was !== "function") continue;
      owner[name] = function (this: unknown, ...args: any[]) {
        const path = args
          .slice(0, 2)
          .map(String)
          .find((p) => p.startsWith(home));
        const reads = name.startsWith("open") && [undefined, "r", 0].includes(args[1]);
        if (path && !reads && phase !== "running" && phase !== "jumped")
          say(
            `WRITE ${prefix}${name} ${path.slice(home.length)} home:${existsSync(home)} by ${stack()}`,
          );
        return was.apply(this, args);
      };
    }
  syncBuiltinESMExports();
}
export async function look(ms: number) {
  const end = performance.now() + ms;
  let was: boolean | undefined;
  while (performance.now() < end) {
    const is = existsSync(home);
    if (is !== was)
      say(
        `home exists: ${is}${is ? ` ${readdirSync(home, { recursive: true }).slice(0, 40).join(", ")}` : ""}`,
      );
    was = is;
    await new Promise((r) => setTimeout(r, 20));
  }
}

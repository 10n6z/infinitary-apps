import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type BackgroundContext, writeInstalled } from "../../src/core/helper/background";
import { lockFolder } from "../../src/core/helper/lock";
import type { LaunchctlResult } from "../../src/core/helper/serviceLifecycle";
import { startedAfterUpdate } from "../../src/core/helper/workForUpdate";
import { scratchDir } from "./scratchDirs";

/**
 * launchd as a Mac's work meets it over its app's update, in this process:
 * it holds the agent or not, its run takes the real work folder as `work
 * run` does, a bootout answers before the run it ends is gone, and a
 * bootstrap while that run still ends answers 5 and loads nothing. No test
 * loads a real agent.
 */

/** How the run takes its stop: at once, a moment later, or only once launchd forces it, past the update's wait. */
export type RunEnds = "at-once" | "later" | "forced";

/** A live process that is not this one, as the folder's lock names the run. */
const RUN_PID = process.ppid;
const LATER_MS = 30;
/** The update's own wait here, and launchd's force after it. */
export const STOP_WAIT_MS = 150;
const FORCED_MS = 300;

export function workLaunchd(options: { app?: string | null } = {}) {
  const dataDir = join(scratchDir("infinitary-work-launchd-"), "work");
  const service = {
    label: "com.example.work",
    file: join(dirname(dataDir), "com.example.work.plist"),
  };
  writeInstalled(dataDir, { service, app: options.app ?? null });
  const asked: string[] = [];
  let ends: RunEnds = "at-once";
  let held = false;
  let pid = RUN_PID;
  /** The process launchd starts at once in place of the run a bootout ends. */
  let next: number | null = null;
  let release: (() => void) | null = null;
  let starts = 0;
  const NOT_HELD: LaunchctlResult = { ok: false, output: "Could not find service", code: 113 };
  const start = () => {
    held = true;
    starts += 1;
    release = lockFolder(dataDir, { pid, alive: () => true });
    startedAfterUpdate(dataDir);
  };
  const gone = () => {
    release?.();
    release = null;
    held = false;
  };
  const context: BackgroundContext = {
    flavor: "dev",
    dataDir,
    homeDir: dirname(dataDir),
    uid: 502,
    launchctl: async (args) => {
      asked.push(String(args[0]));
      switch (args[0]) {
        case "bootout":
          if (!held) return NOT_HELD;
          if (ends === "at-once") {
            gone();
            if (next !== null) {
              pid = next;
              start();
            }
          } else setTimeout(gone, ends === "later" ? LATER_MS : FORCED_MS);
          return { ok: true, output: "" };
        case "bootstrap":
          if (held) return { ok: false, output: "Input/output error", code: 5 };
          start();
          return { ok: true, output: "" };
        case "print":
          return held || !args[1]?.includes("/com.") ? { ok: true, output: "" } : NOT_HELD;
        default:
          return { ok: true, output: "" };
      }
    },
  };
  return {
    context,
    dataDir,
    service,
    asked,
    /** Whether launchd holds the agent or its run holds the folder. */
    running: () => held || release !== null,
    starts: () => starts,
    /** The run of a computer that joined, as its login starts it. */
    joinedAndRunning: () => {
      writeFileSync(join(dataDir, "home.json"), "{}\n");
      start();
    },
    start,
    pid: () => pid,
    startsAgainAs: (process: number) => {
      next = process;
    },
    endsRun: (how: RunEnds) => {
      ends = how;
    },
    /** Whether the folder's holder still runs, for a holder this stand-in made up. */
    alive: (asked: number) => asked === pid && release !== null,
  };
}

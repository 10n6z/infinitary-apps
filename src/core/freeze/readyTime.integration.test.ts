import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAlone } from "../../../tests/helpers/runAlone";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { hostEnv } from "../hostEnv";
import { type FreezeLine, FreezeRecorder } from "./freezeRecorder";
import { armWatchdog } from "./watchdog";

// INF-17894: "Make each main-thread freeze record say how long that thread was
// ready to run but not running." These run the real threads against the real
// system; readyTime.test.ts holds the arithmetic and the unavailable answers.

const HOLD_MS = 800;

// Each case runs the recorder a second, then stalls it (docs/test-cohorts/ready-time.md).
vi.setConfig({ testTimeout: 10_000 });

const undo: (() => unknown)[] = [];
afterEach(async () => {
  for (const each of undo.splice(0).reverse()) await each();
});

/** The first stall of a recorder that has had time to start its threads, and what it says of the ready time. */
async function stallOf(hold: () => void) {
  armWatchdog();
  const path = join(scratchDir("infinitary-freeze-ready-"), "freezes.jsonl");
  let held = false;
  let tell: (line: FreezeLine) => void = () => {};
  const recorded = new Promise<FreezeLine>((resolve) => {
    tell = resolve;
  });
  const recorder = new FreezeRecorder({
    recordPath: path,
    childEnv: hostEnv(),
    onFreeze: (line) => {
      // A busy runner can stall the main thread before the hold does.
      if (held && "wallMs" in line && line.wallMs >= HOLD_MS) tell(line);
    },
  });
  undo.push(() => recorder.stop());
  recorder.start();
  await new Promise((done) => setTimeout(done, 1_000));
  held = true;
  hold();
  const line = await recorded;
  if (!line.ready || !("ms" in line.ready)) {
    throw new Error(`no ready time: ${JSON.stringify(line.ready)}`);
  }
  return { line, ready: line.ready };
}

function spin(): void {
  const until = performance.now() + HOLD_MS;
  while (performance.now() < until);
}

describe.runIf(process.platform !== "win32")("a real stall's ready time", () => {
  it("is next to none while the main thread waits for something else", async () => {
    const { ready } = await stallOf(() =>
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, HOLD_MS),
    );
    expect(ready.ms).toBeLessThan(ready.overMs / 4);
  });

  it("and its processor time fill a stall that never waits", async () => {
    const { line, ready } = await stallOf(spin);
    expect(ready.ms + line.cpuMs).toBeGreaterThan(ready.overMs * 0.75);
  });
});

/** The main thread's time ready with no processor so far, as Linux itself counts it. */
const kernelReadyMs = () =>
  Number(readFileSync(`/proc/self/task/${process.pid}/schedstat`, "utf8").split(" ")[1]) / 1e6;

describe.runIf(process.platform === "linux")("a main thread kept from its processor", () => {
  it("was ready for as long as Linux's own count says", async () => {
    const taskset = (...args: string[]) =>
      execFileSync("taskset", args, { env: hostEnv(), encoding: "utf8" });
    const main = String(process.pid);
    const allowed = taskset("-cp", main).split(": ")[1]?.trim() ?? "";
    const one = allowed.split(/[-,]/)[0] ?? "";
    // The main thread alone shares one processor with three others that never rest.
    for (let each = 0; each < 3; each++) {
      const busy = spawn("taskset", ["-c", one, "sh", "-c", "while :; do :; done"], {
        env: hostEnv(),
        stdio: "ignore",
      });
      undo.push(() => busy.kill("SIGKILL"));
    }
    undo.push(() => taskset("-cp", allowed, main));
    taskset("-cp", one, main);
    let kernelMs = 0;
    const { line, ready } = await stallOf(() => {
      const before = kernelReadyMs();
      spin();
      kernelMs = kernelReadyMs() - before;
    });
    expect(kernelMs).toBeGreaterThan(line.wallMs / 3);
    const expected = (kernelMs * ready.overMs) / line.wallMs;
    expect(Math.abs(ready.ms - expected)).toBeLessThan(ready.overMs * 0.15);
  });
});

/**
 * Runs `work` in a process of its own that can start recorders (`record`) and
 * hold still until the newest one's ready thread is inside koffi, and `ms`
 * more (`intoKoffi`). A busy runner can keep the process from seeing the
 * thread inside at all, so the wait has an end; `inside` counts the times it did.
 */
function endingRecorders(work: string) {
  return runAlone(
    "src/core/freeze/freezeRecorder.ts",
    `const { Worker } = await import("node:worker_threads");
const hold = setInterval(() => {}, 60_000);
let watchdog;
let koffiGate;
const post = Worker.prototype.postMessage;
Worker.prototype.postMessage = function (message, ...rest) {
  if (message?.record) {
    watchdog = this;
    koffiGate = message.record.koffiGate;
  }
  return post.call(this, message, ...rest);
};
const record = () => {
  const recorder = new thread.FreezeRecorder({
    recordPath: ${JSON.stringify(join(scratchDir("infinitary-freeze-koffi-"), "freezes.jsonl"))},
    onFreeze() {},
  });
  recorder.start();
  return recorder;
};
let inside = 0;
const intoKoffi = (ms) => {
  const lost = performance.now() + 500;
  while (Atomics.load(koffiGate, 0) === 0 && performance.now() < lost);
  if (Atomics.load(koffiGate, 0) !== 0) inside += 1;
  const until = performance.now() + ms;
  while (performance.now() < until);
};
${work}
clearInterval(hold);`,
  );
}

// INF-20116: "On a Mac, stopping the freeze recorder at any moment, including while its ready
// thread is still loading koffi, never ends the process; shown by a check that ends that thread
// at varied moments". Off a Mac the thread uses no koffi. The load takes about 3 ms, 30 to 90 ms
// after the recorder starts.
describe.runIf(process.platform === "darwin")("ending the ready thread at any moment", () => {
  it.each([
    [
      "the recorder stops as its threads start",
      `for (let ms = 0; ms < 96; ms += 4) {
  const recorder = record();
  await new Promise((done) => setTimeout(done, ms));
  await recorder.stop();
}`,
    ],
    [
      "the recorder stops with the thread inside koffi",
      `for (let ms = 0; ms < 4; ms += 0.25) {
  const recorder = record();
  intoKoffi(ms);
  await recorder.stop();
}
if (!inside) throw new Error("no stop met the thread inside koffi");`,
    ],
    [
      "the watchdog fails with the thread inside koffi",
      `for (let ms = 0; ms < 4; ms += 0.25) {
  record();
  intoKoffi(ms);
  const ended = new Promise((resolve) => watchdog.once("exit", resolve));
  watchdog.postMessage({ at: null });
  await ended;
}
if (!inside) throw new Error("no failure met the thread inside koffi");`,
    ],
  ])("leaves the process running when %s", async (_when, work) => {
    const ran = endingRecorders(work);
    await vi.waitFor(() => expect(ran.ended).toBeDefined(), 9_000);
    expect({ ended: ran.ended, errors: ran.errors }).toEqual({
      ended: { code: 0, signal: null },
      errors: "",
    });
  });

  it("lets a process that ends with its recorder running end as it asked", async () => {
    const runs = [0, 1, 2, 3].map((ms) =>
      endingRecorders(`record();\nintoKoffi(${ms});\nprocess.exit(inside ? 7 : 8);`),
    );
    await vi.waitFor(() => expect(runs.every((ran) => ran.ended)).toBe(true), 9_000);
    const codes = runs.map((ran) => (ran.ended as { code: number | null }).code);
    expect(codes.filter((code) => code !== 7 && code !== 8)).toEqual([]);
    expect(codes).toContain(7);
  });
});

import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { processRoots } from "../placed/processRoots";
import { readWindowsTable, windowsJobs } from "../placed/windowsProcesses";
import { answerTarget, probeLoopback } from "./pageAnswers";
import { PAGE_START_LOG, type PageStart, PageStarts } from "./pageStarts";

/**
 * A page's saved start on Windows (docs/task-browser.md, "Starting a page
 * again"; AUI-97): its Node loopback listener started through `open --start`
 * stops with the task's browser, including while a crewmate's turn runs and
 * after the shell that started it exits, and reopening starts fresh content
 * rather than the old listener's stale response. The start leads a Windows
 * job of its own, so stopping it ends exactly that job, never taskkill /T's
 * stale PID tree.
 */

// A hosted Windows machine at times stalls every program it starts by seconds;
// each case starts Git Bash and Node and waits for a real loopback server.
vi.setConfig({ testTimeout: 90_000 });

const WAIT_MS = 30_000;
const windows = process.platform === "win32";
const started: PageStarts[] = [];
const decoys: ChildProcess[] = [];

afterEach(() => {
  for (const starts of started.splice(0)) starts.stopAll();
  for (const decoy of decoys.splice(0)) decoy.kill();
});

function startsIn(folders: string): PageStarts {
  const starts = new PageStarts({ folderOf: (taskId) => join(folders, taskId) });
  started.push(starts);
  return starts;
}

/** A loopback port nothing listens on now. */
async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

function startFor(port: number, command: string, folder: string): PageStart {
  return { command, folder, origin: `http://127.0.0.1:${port}`, withinMs: 60_000 };
}

/** A path in the form Git Bash reads on its command line. */
function bashPath(path: string): string {
  return path.replaceAll("\\", "/");
}

function bashQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/**
 * A server script that reads the page's content once when it starts and
 * serves that response on the loopback port, writing its own PID and, when
 * asked, a ready file once it listens.
 */
function writeServer(
  folders: string,
  port: number,
  page: string,
  pidFile: string,
  readyFile?: string,
): string {
  const script = join(folders, `server-${port}.cjs`);
  writeFileSync(
    script,
    `const fs = require("node:fs");\nconst http = require("node:http");\nconst body = fs.readFileSync(${JSON.stringify(page)}, "utf8");\nconst ready = ${JSON.stringify(readyFile ?? null)};\nfs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));\nhttp.createServer((q, s) => s.end(body)).listen(${port}, "127.0.0.1", () => {\n  console.log("listening");\n  if (ready) fs.writeFileSync(ready, "");\n});\n`,
  );
  return bashPath(script);
}

function alive(pid: number): boolean {
  return readWindowsTable()?.some((row) => row.pid === pid && !row.exited) ?? false;
}

describe.skipIf(!windows)("a page start's Windows job", () => {
  it("ends a started Node listener when the browser stops during its crewmate's turn, and ends only the start's own job", async () => {
    const folders = scratchDir("infinitary-page-starts-win-");
    const starts = startsIn(folders);
    const port = await freePort();
    const target = answerTarget(`http://127.0.0.1:${port}/`);
    if (!target) throw new Error("no target");
    const page = join(folders, "page.txt");
    const pidFile = join(folders, "server.pid");
    writeFileSync(page, "ok");
    const server = writeServer(folders, port, page, pidFile);
    const command = `${bashQuote(bashPath(process.execPath))} ${bashQuote(server)}`;
    const start = startFor(port, command, folders);
    expect((await starts.run("t1", start, target)).kind).toBe("answered");
    const serverPid = Number(readFileSync(pidFile, "utf8"));
    expect(serverPid).toBeGreaterThan(0);
    expect(alive(serverPid)).toBe(true);
    const rootPid = [...processRoots.read()].find(([, owner]) => owner === "t1")?.[0];
    expect(rootPid).toEqual(expect.any(Number));
    expect(windowsJobs.started(rootPid ?? 0)).toEqual(expect.any(String));
    // An unrelated program outside this start's job must survive the stop.
    const decoy = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
      stdio: "ignore",
      windowsHide: true,
    });
    decoys.push(decoy);
    const decoyPid = decoy.pid;
    expect(decoyPid).toEqual(expect.any(Number));
    await expect.poll(() => alive(decoyPid ?? 0), { timeout: WAIT_MS }).toBe(true);
    // The browser stops while the crewmate's turn runs.
    starts.turn("t1", true, true);
    starts.stopWithBrowser("t1");
    await expect.poll(() => probeLoopback("127.0.0.1", port), { timeout: WAIT_MS }).toBe("refused");
    await expect.poll(() => alive(serverPid), { timeout: WAIT_MS }).toBe(false);
    await expect
      .poll(() => windowsJobs.started(rootPid ?? 0), { timeout: WAIT_MS })
      .toBeUndefined();
    expect(alive(decoyPid ?? 0)).toBe(true);
    expect(readFileSync(join(folders, "t1", PAGE_START_LOG), "utf8")).toContain("listening");
  });

  it("serves fresh content when the page starts again after a stop during its crewmate's turn", async () => {
    const folders = scratchDir("infinitary-page-starts-win-");
    const starts = startsIn(folders);
    const port = await freePort();
    const target = answerTarget(`http://127.0.0.1:${port}/`);
    if (!target) throw new Error("no target");
    const page = join(folders, "page.txt");
    const pidFile = join(folders, "server.pid");
    writeFileSync(page, "preview v1");
    const server = writeServer(folders, port, page, pidFile);
    const command = `${bashQuote(bashPath(process.execPath))} ${bashQuote(server)}`;
    const start = startFor(port, command, folders);
    expect((await starts.run("t1", start, target)).kind).toBe("answered");
    const oldPid = Number(readFileSync(pidFile, "utf8"));
    starts.turn("t1", true, true);
    starts.stopWithBrowser("t1");
    await expect.poll(() => probeLoopback("127.0.0.1", port), { timeout: WAIT_MS }).toBe("refused");
    await expect.poll(() => alive(oldPid), { timeout: WAIT_MS }).toBe(false);
    // The source changed while the page was stopped; reopening starts a new build
    // and never receives the old listener's stale response.
    writeFileSync(page, "preview v2");
    starts.turn("t1", false, true);
    expect((await starts.run("t1", start, target)).kind).toBe("answered");
    expect(await fetch(`http://127.0.0.1:${port}/`).then((response) => response.text())).toBe(
      "preview v2",
    );
    const newPid = Number(readFileSync(pidFile, "utf8"));
    expect(newPid).not.toBe(oldPid);
    expect(alive(newPid)).toBe(true);
  });

  it("still ends a listener the start's shell left behind after it exits", async () => {
    const folders = scratchDir("infinitary-page-starts-win-");
    const starts = startsIn(folders);
    const port = await freePort();
    const target = answerTarget(`http://127.0.0.1:${port}/`);
    if (!target) throw new Error("no target");
    const page = join(folders, "page.txt");
    const pidFile = join(folders, "server.pid");
    const readyFile = join(folders, "ready");
    const releaseShell = join(folders, "release-shell");
    writeFileSync(page, "ok");
    const server = writeServer(folders, port, page, pidFile, readyFile);
    const command = `${bashQuote(bashPath(process.execPath))} ${bashQuote(server)} & while [ ! -f ${bashQuote(bashPath(readyFile))} ]; do sleep 0.05; done; while [ ! -f ${bashQuote(bashPath(releaseShell))} ]; do sleep 0.05; done`;
    const start = startFor(port, command, folders);
    expect((await starts.run("t1", start, target)).kind).toBe("answered");
    const serverPid = Number(readFileSync(pidFile, "utf8"));
    const rootPid = [...processRoots.read()].find(([, owner]) => owner === "t1")?.[0];
    expect(rootPid).toEqual(expect.any(Number));
    // The shell exits while its listener keeps serving.
    writeFileSync(releaseShell, "");
    await expect
      .poll(() => [...processRoots.read()].find(([, owner]) => owner === "t1"), {
        timeout: WAIT_MS,
      })
      .toBeUndefined();
    expect(alive(serverPid)).toBe(true);
    expect(await probeLoopback("127.0.0.1", port)).toBe("answered");
    expect(windowsJobs.started(rootPid ?? 0)).toEqual(expect.any(String));
    starts.stop("t1");
    await expect.poll(() => probeLoopback("127.0.0.1", port), { timeout: WAIT_MS }).toBe("refused");
    await expect.poll(() => alive(serverPid), { timeout: WAIT_MS }).toBe(false);
    await expect
      .poll(() => windowsJobs.started(rootPid ?? 0), { timeout: WAIT_MS })
      .toBeUndefined();
  });
});

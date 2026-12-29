import type { PersonalExtensionView } from "@shared/personal/manifest";
import { FRAME_BRIDGE_VERSION } from "@shared/plugins/bridge";
import { frameMountUrl } from "@shared/plugins/frameDocument";
import { beforeEach, expect, test } from "vitest";
import { commands } from "vitest/browser";
import type { FakeBridge } from "./bridge";
import { NOTES, notesFailedText, notesWindow } from "./notesPanel";
import { openSize, openWindow } from "./window";

/**
 * INF-21957, the captain: "my left rail would occasionally flash for a split
 * second. it feels like a panel rendered itself empty briefly and quickly
 * refreshed. we need to avoid this". A panel's old page was dropped as its new
 * one was asked for, so its place stood blank until the new one had drawn.
 *
 * Data: the Notes panel, its version changed as a saved file changes it. Each
 * page is played over the bridge from inside its own iframe: born, asking,
 * drawing. The main process holds its word to the watchdog but in the last
 * test, where it is the watchdog that acts.
 */

const V = FRAME_BRIDGE_VERSION;
const frames = () => [
  ...document.querySelectorAll<HTMLIFrameElement>('[data-side-panel="notes"] iframe'),
];
const mounts = () => frames().map((frame) => frame.dataset.frameMount);
/** The pages on screen: laid out, opaque and not waiting out of sight. */
const onScreen = () =>
  frames()
    .filter((frame) => getComputedStyle(frame).opacity !== "0" && frame.offsetHeight > 0)
    .map((frame) => frame.dataset.frameMount);

let bridge: FakeBridge;
let asked: number;
let refuse: boolean;
let unmounted: string[];

beforeEach(async () => {
  asked = 0;
  refuse = false;
  unmounted = [];
  bridge = notesWindow(() => {
    if (refuse) return { refused: "no-entry" };
    asked += 1;
    return { mountId: `notes-${asked}`, url: frameMountUrl(`notes-${asked}`) };
  });
  bridge.answer("inf:frames:alive", () => new Promise(() => {}));
  bridge.answer("inf:frames:unmount", (mountId) => {
    unmounted.push(String(mountId));
    return { ok: true };
  });
  await openSize();
  await openWindow(bridge);
  await expect.poll(() => frames().length).toBe(1);
  // The dev build's StrictMode asks for the first mount twice and releases one at once.
  await expect.poll(() => unmounted.length).toBe(asked - 1);
});

/** A saved file gives the panel a new version, which its page is mounted anew for. */
function saveVersion(version: string): void {
  const next: PersonalExtensionView = { ...NOTES, frame: { version } };
  bridge.push("inf:plugins:personal", { extensions: [next] });
}

/** Runs `script` in the page of `mount`, found by the name its iframe has. */
function inPage(mount: string | undefined, script: string): Promise<unknown> {
  const frame = frames().find((each) => each.dataset.frameMount === mount);
  if (!frame) throw new Error(`no page ${mount}`);
  return commands.evaluateInFrame(frame.name, script);
}

/** The page is born, answers pings from then on, and asks for one stored value. */
const born = (mount: string | undefined) =>
  inPage(
    mount,
    `() => {
      window.say = (message) => parent.postMessage({ fm: ${V}, ...message }, "*");
      addEventListener("message", ({ data }) => {
        if (data?.type === "ping" && !window.stuck) say({ type: "pong", seq: data.seq });
      });
      say({ type: "ready", document: name });
    }`,
  );
const draws = (mount: string | undefined, height: number) =>
  inPage(
    mount,
    `() => say({ type: "resize", document: name, height: ${height}, width: 200, initialized: true })`,
  );

test("a changed panel's old page stays on screen until its new one has drawn", async () => {
  const [old] = mounts();
  await born(old);
  await draws(old, 90);
  await expect.poll(onScreen).toEqual([old]);

  saveVersion("fedcba9876543210");
  await expect.poll(() => frames().length).toBe(2);
  const next = mounts()[1];
  await born(next);
  // Born and answering, with nothing drawn: the old page is still the one to see.
  await new Promise((done) => setTimeout(done, 600));
  expect(onScreen()).toEqual([old]);
  expect(frames().map((frame) => frame.inert)).toEqual([false, true]);
  expect(unmounted).not.toContain(old);

  await draws(next, 120);
  await expect.poll(mounts).toEqual([next]);
  expect(onScreen()).toEqual([next]);
  expect(frames()[0]?.offsetHeight).toBe(120);
  await expect.poll(() => unmounted).toContain(old);
});

test("a new page with nothing to show takes its place as an empty panel", async () => {
  const [old] = mounts();
  await born(old);
  await draws(old, 90);
  saveVersion("fedcba9876543210");
  await expect.poll(() => frames().length).toBe(2);
  const next = mounts()[1];
  await born(next);
  await draws(next, 0);
  await expect.poll(mounts).toEqual([next]);
});

test("a newer version while one waits replaces the waiting page, not the one on screen", async () => {
  const [old] = mounts();
  await born(old);
  await draws(old, 90);
  saveVersion("fedcba9876543210");
  await expect.poll(() => frames().length).toBe(2);
  const waiting = mounts()[1];
  saveVersion("00000000ffffffff");
  await expect.poll(() => mounts().length === 2 && mounts()[1] !== waiting).toBe(true);
  expect(onScreen()).toEqual([old]);
  await expect.poll(() => unmounted).toContain(waiting);
  const last = mounts()[1];
  await born(last);
  await draws(last, 120);
  await expect.poll(mounts).toEqual([last]);
});

test("a new version that cannot be opened says so", async () => {
  const [old] = mounts();
  await born(old);
  await draws(old, 90);
  refuse = true;
  saveVersion("fedcba9876543210");
  await expect.poll(notesFailedText).not.toBe("");
  expect(frames()).toEqual([]);
});

test("a page that stopped answering is not kept for the one that replaces it", async () => {
  bridge.answer("inf:frames:alive", { ok: true });
  const [old] = mounts();
  await born(old);
  await draws(old, 90);
  await inPage(old, "() => { window.stuck = true; }");
  await expect.poll(() => mounts().includes(old), { timeout: 20_000 }).toBe(false);
}, 40_000);

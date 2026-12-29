import type { PersonalExtensionView } from "@shared/personal/manifest";
import { FRAME_BRIDGE_VERSION } from "@shared/plugins/bridge";
import { frameMountUrl } from "@shared/plugins/frameDocument";
import { expect, test } from "vitest";
import { commands } from "vitest/browser";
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
 * part, where it is the watchdog that acts.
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
/**
 * Runs `script` in the page of `mount`. Its iframe is titled apart from the
 * other's for the call: the two share the panel's title, and an address that
 * serves nothing here leaves the frame without its name.
 */
async function inPage(mount: string | undefined, script: string): Promise<void> {
  const frame = frames().find((each) => each.dataset.frameMount === mount);
  if (!frame || !mount) throw new Error(`no page ${mount}`);
  const { title } = frame;
  frame.title = mount;
  await commands.evaluateInFrame({ title: mount }, script);
  frame.title = title;
}

/** The page is born, and answers pings from then on. */
const born = (mount: string | undefined) =>
  inPage(
    mount,
    `() => {
      window.say = (message) => parent.postMessage({ fm: ${V}, ...message }, "*");
      addEventListener("message", ({ data }) => {
        if (data?.type === "ping" && !window.stuck) say({ type: "pong", seq: data.seq });
      });
      say({ type: "ready", document: "page" });
    }`,
  );
const draws = (mount: string | undefined, height: number) =>
  inPage(
    mount,
    `() => say({ type: "resize", document: "page", height: ${height}, width: 200, initialized: true })`,
  );

test("a panel's page stays on screen until the page that replaces it has drawn", async () => {
  let asked = 0;
  let refuse = false;
  const unmounted: string[] = [];
  const bridge = notesWindow(() => {
    if (refuse) return { refused: "no-entry" };
    asked += 1;
    return { mountId: `notes-${asked}`, url: frameMountUrl(`notes-${asked}`) };
  });
  bridge.answer("inf:frames:alive", () => new Promise(() => {}));
  bridge.answer("inf:frames:unmount", (mountId) => {
    unmounted.push(String(mountId));
    return { ok: true };
  });
  /** A saved file gives the panel a new version, which its page is mounted anew for. */
  let version = 0;
  const save = () => {
    version += 1;
    const next: PersonalExtensionView = {
      ...NOTES,
      frame: { version: `${version}`.padStart(16, "0") },
    };
    bridge.push("inf:plugins:personal", { extensions: [next] });
  };
  /** Saves, and answers with the page that then waits behind `shown`. */
  const saved = async (shown: string | undefined) => {
    save();
    await expect.poll(() => mounts().length === 2 && mounts()[0] === shown).toBe(true);
    return mounts()[1];
  };
  await openSize();
  await openWindow(bridge);
  await expect.poll(() => frames().length).toBe(1);
  // The dev build's StrictMode asks for each first mount twice, and the fonts may mount it once more.
  await new Promise((done) => setTimeout(done, 500));
  const [first] = mounts();
  await born(first);
  await draws(first, 90);
  await expect.poll(onScreen).toEqual([first]);

  // Born and answering, with nothing drawn: the first page is still the one to see.
  const second = await saved(first);
  await born(second);
  await new Promise((done) => setTimeout(done, 600));
  expect(onScreen()).toEqual([first]);
  expect(frames().map((frame) => frame.inert)).toEqual([false, true]);
  expect(unmounted).not.toContain(first);
  await draws(second, 120);
  await expect.poll(mounts).toEqual([second]);
  expect(onScreen()).toEqual([second]);
  await expect.poll(() => frames()[0]?.offsetHeight).toBe(120);
  await expect.poll(() => unmounted).toContain(first);

  // A newer version replaces the page that waits, not the one on screen.
  const passed = await saved(second);
  save();
  await expect.poll(() => mounts().length === 2 && mounts()[1] !== passed).toBe(true);
  expect(onScreen()).toEqual([second]);
  await expect.poll(() => unmounted).toContain(passed);
  const third = mounts()[1];
  await born(third);
  await draws(third, 120);
  await expect.poll(mounts).toEqual([third]);

  // A new page that has nothing to show takes its place, as an empty panel.
  const empty = await saved(third);
  await born(empty);
  await draws(empty, 0);
  await expect.poll(mounts).toEqual([empty]);

  // A version that cannot be opened says so.
  refuse = true;
  save();
  await expect.poll(notesFailedText).not.toBe("");
  expect(frames()).toEqual([]);

  // A page that stopped answering is not kept for the one that replaces it.
  refuse = false;
  save();
  await expect.poll(() => frames().length).toBe(1);
  const [stuck] = mounts();
  await born(stuck);
  await draws(stuck, 90);
  await expect.poll(onScreen).toEqual([stuck]);
  bridge.answer("inf:frames:alive", { ok: true });
  await inPage(stuck, "() => { window.stuck = true; }");
  await expect.poll(() => mounts().includes(stuck), { timeout: 20_000 }).toBe(false);
}, 60_000);

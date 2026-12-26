import type { HostBrowserViewport } from "@core/host";
import type { ProtocolState } from "./pageProtocol";
import type { ProtocolSend } from "./wheelScroll";

/**
 * The sharp still of a resting page (docs/task-browser.md, "Pictures for a
 * small view"). The picture stream always sends one pixel per point, so the
 * browser's own screenshot takes it, scaled as it is drawn: the page sees no
 * resize and no other pixel ratio. While it runs the browser holds the
 * page's layout and puts back at its end the one it found, so a resize sent
 * meanwhile would be lost, and one waits for the other.
 */

/** The watched page's pictures: sharp enough to read, small enough to stream. */
export const WATCH_QUALITY = 80;
/** A still's pixels per point. */
const STILL_SCALE = 2;
/** How long a resize or a crewmate's picture waits for a still, which takes well under this unless the page is stopped. */
const STILL_WAIT_MS = 1_000;

/** Whether a frame of the page's stream caught a still being drawn: it is that much larger than the page. */
export function stillFrame(
  size: HostBrowserViewport,
  frame: { deviceWidth?: number; deviceHeight?: number } | undefined,
): boolean {
  return (
    frame?.deviceWidth === size.width * STILL_SCALE &&
    frame.deviceHeight === size.height * STILL_SCALE
  );
}

/** Once no still runs, or soon: a page stopped on a dialog may never finish one. */
export async function stillDone(state: ProtocolState): Promise<void> {
  if (!state.still) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    state.still,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, STILL_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
}

/** Takes a crewmate's picture, never beside a still. */
export async function besideStill<T>(state: ProtocolState, take: () => Promise<T>): Promise<T> {
  await stillDone(state);
  const taking = take();
  state.captured = taking.catch(() => undefined);
  return taking;
}

/** The visible page at two pixels per point, or nothing when the page changed its size meanwhile. */
export async function takeStill(
  send: ProtocolSend,
  state: ProtocolState,
  after: { layOut: () => Promise<unknown>; restream: () => Promise<unknown> },
): Promise<string | undefined> {
  await state.captured;
  if (state.still) return undefined;
  let done = (): void => undefined;
  state.still = new Promise((resolve) => {
    done = resolve;
  });
  const size = state.size;
  try {
    const { cssVisualViewport: view } = await send<{
      cssVisualViewport: { pageX: number; pageY: number };
    }>("Page.getLayoutMetrics");
    const { data } = await send<{ data: string }>("Page.captureScreenshot", {
      format: "jpeg",
      quality: WATCH_QUALITY,
      clip: {
        x: view.pageX,
        y: view.pageY,
        width: size.width,
        height: size.height,
        scale: STILL_SCALE,
      },
    });
    return state.size === size ? data : undefined;
  } finally {
    // A resize that stopped waiting for this one was undone as it ended.
    if (state.size !== size) await after.layOut().catch(() => undefined);
    state.still = undefined;
    done();
    // What the page drew as the still began may have reached the stream at the
    // still's size alone, and a page that rests again draws no other frame.
    await after.restream().catch(() => undefined);
  }
}

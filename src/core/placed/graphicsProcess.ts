import type { GraphicsAnswer } from "./graphicsReader";
import { readGraphicsBusy, readGraphicsTimes } from "./macGraphics";

/**
 * The graphics reads' own process. The driver's values pass through the
 * system's own calls (./macGraphics.ts), and one handed a bad address ends the
 * process that made it, which no `catch` stops; here that costs one reading.
 * It answers each message with one reading.
 *
 * The same file runs under Electron's `utilityProcess` in the app (reached
 * through `HostCapabilities.graphicsProcess`) and under a plain `fork` in tests.
 */

function reading(): GraphicsAnswer {
  const busy = readGraphicsBusy();
  const times = readGraphicsTimes();
  return {
    ...(busy === undefined ? {} : { busy }),
    ...(times === undefined ? {} : { times: [...times] }),
  };
}

const electronPort = (
  process as unknown as {
    parentPort?: {
      postMessage: (message: unknown) => void;
      on: (event: "message", listener: () => void) => void;
    };
  }
).parentPort;

if (electronPort) electronPort.on("message", () => electronPort.postMessage(reading()));
else {
  process.on("message", () => process.send?.(reading()));
  process.on("disconnect", () => process.exit(0));
}

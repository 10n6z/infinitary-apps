import { join } from "node:path";
import zlib from "node:zlib";
import { expect, it, vi } from "vitest";
import { codexStandInRuntime, startCodexStandIn } from "../../../tests/helpers/codexDialect";
import { pngImage } from "../../../tests/helpers/images";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { catalogRefreshesSettled } from "./modelRuntime";

// #1800: synchronous compression blocks input. The async default waits for the busy
// thread every 16 KiB, so check output granularity rather than a machine-specific time.
it("sends a readable Codex picture request with large asynchronous zstd chunks", async () => {
  const service = await startCodexStandIn(() => ({ text: "Done.", stop: "complete" }));
  try {
    const store = join(scratchDir("codex-compression-"), "store");
    const provider = "fm-codex-standin";
    const id = "gpt-6.1-sol";
    const runtime = await codexStandInRuntime(service.url, store, provider, id);
    const model = runtime.getModel(provider, id);
    if (!model) throw new Error("The Codex stand-in has no model.");
    const text = "Describe the color of this picture.";
    const encodings: (string | null)[] = [];
    using blocking = vi.spyOn(zlib, "zstdCompressSync");
    using compress = vi.spyOn(zlib, "zstdCompress");
    const reply = await runtime
      .streamSimple(
        { ...model, input: ["text", "image"] },
        {
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text },
                { type: "image", ...pngImage },
              ],
              timestamp: 0,
            },
          ],
        },
        {
          transport: "sse",
          fetch: (url, init) => {
            encodings.push(new Headers(init?.headers).get("content-encoding"));
            return fetch(url, init);
          },
        },
      )
      .result();
    expect(reply.stopReason).toBe("stop");
    expect(encodings).toEqual(["zstd"]);
    expect(service.requests[0]?.raw).toContain(text);
    expect(service.requests[0]?.raw).toContain(pngImage.data);
    expect(blocking).not.toHaveBeenCalled();
    const chunkSize = compress.mock.calls[0]?.[1]?.chunkSize ?? zlib.constants.Z_DEFAULT_CHUNK;
    expect(chunkSize).toBeGreaterThanOrEqual(1 << 20);
  } finally {
    await catalogRefreshesSettled();
    await service.close();
  }
});

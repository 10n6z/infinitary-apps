import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { downloadUpdate } from "./updateDownload";
import { githubTwin, worthMoving } from "./updateSource";

// The approved plan "app updates on networks that reach Cloudflare badly": an
// update that crawls, stalls or cannot reach our host finishes from GitHub's
// copy, and only a file matching our feed's checksum is ever kept.

const NAME = "infinitary-0.8.22-linux-x86_64.AppImage";
const HOST = `https://downloads.getinfinitary.com/releases/v0.8.22/${NAME}`;
const GITHUB = `https://github.com/infinitary-labs/infinitary-apps/releases/download/v0.8.22/${NAME}`;

/** The published file, which a crawl of `CRAWL` bytes a second takes 750 seconds to send. */
const FILE = Buffer.alloc(300_000, "the published build ");
const CRAWL = 400;
/** What a speed test is sent: more than it asks for, as from a server that ignores the range. */
const TEST_BODY = Buffer.alloc(4_000_000);
const ALTERED = Buffer.from(FILE);
ALTERED[5] = 0;
const SHA256 = createHash("sha256").update(FILE).digest("hex");

/** How a place answers one download. */
type Answer = "whole" | "altered" | "crawls" | "stalls" | "unreachable" | "refuses" | "breaks off";
const ANSWERS: Answer[] = [
  "whole",
  "altered",
  "crawls",
  "stalls",
  "unreachable",
  "refuses",
  "breaks off",
];

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance"],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

/** A body sending `perSecond` bytes each second until it has sent `bytes`. */
function paced(bytes: Buffer, perSecond: number, signal: AbortSignal | null | undefined) {
  let sent = 0;
  let timer: ReturnType<typeof setInterval>;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      timer = setInterval(() => {
        if (perSecond === 0) return;
        controller.enqueue(new Uint8Array(bytes.subarray(sent, sent + perSecond)));
        sent += perSecond;
        if (sent >= bytes.length) {
          clearInterval(timer);
          controller.close();
        }
      }, 1000);
      signal?.addEventListener("abort", () => {
        clearInterval(timer);
        controller.error(signal.reason);
      });
    },
    cancel: () => clearInterval(timer),
  });
}

function answer(how: Answer, signal: AbortSignal | null | undefined): Response {
  const headers = { "content-length": String(FILE.length) };
  switch (how) {
    case "whole":
      return new Response(new Uint8Array(FILE), { headers });
    case "altered":
      return new Response(new Uint8Array(ALTERED), { headers });
    case "crawls":
      return new Response(paced(FILE, CRAWL, signal), { headers });
    case "stalls":
      return new Response(paced(FILE, 0, signal), { headers });
    case "refuses":
      return new Response("unavailable", { status: 503 });
    case "unreachable":
      throw new TypeError("fetch failed");
    case "breaks off":
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(FILE.subarray(0, 1000)));
          },
          pull(controller) {
            controller.error(new TypeError("terminated"));
          },
        }),
        { headers },
      );
  }
}

/**
 * Runs one update with each place's answers in turn, the last one repeating;
 * `speeds` is each place's bytes a second in a speed test. Time passes only
 * as the download waits, up to `limitSeconds`.
 */
async function update(options: {
  host: Answer[];
  github: Answer[];
  speeds?: { host?: number; github?: number };
  limitSeconds?: number;
}) {
  const file = join(scratchDir("inf-update-source-"), NAME);
  const asked: string[] = [];
  const started = performance.now();
  const turns = { host: 0, github: 0 };
  const fetchImpl = (async (input: string, init: RequestInit) => {
    const place = input === HOST ? "host" : "github";
    if (input !== HOST && input !== GITHUB) throw new Error(`an address nobody named: ${input}`);
    const range = new Headers(init.headers).get("range");
    const seconds = Math.round((performance.now() - started) / 1000);
    asked.push(`${seconds}s ${place}${range ? ` ${range}` : ""}`);
    if (range)
      return new Response(paced(TEST_BODY, options.speeds?.[place] ?? 1_000_000, init.signal), {
        status: 206,
      });
    const answers = options[place];
    const how = answers[Math.min(turns[place]++, answers.length - 1)] as Answer;
    return answer(how, init.signal);
  }) as unknown as typeof fetch;
  let outcome: "kept" | "waiting" | Error = "waiting";
  const done = downloadUpdate(fetchImpl, { url: HOST, sha256: SHA256 }, file).then(
    () => {
      outcome = "kept";
    },
    (error: Error) => {
      outcome = error;
    },
  );
  const limit = started + (options.limitSeconds ?? 120) * 1000;
  while (outcome === "waiting" && performance.now() < limit) {
    // The file is really written, so each second of the clock waits for the disk's own events.
    for (let turn = 0; turn < 20 && outcome === "waiting"; turn++)
      await new Promise((resolve) => setImmediate(resolve));
    if (outcome === "waiting") await vi.advanceTimersByTimeAsync(1000);
  }
  if (outcome !== "waiting") await done;
  return { outcome: outcome as "kept" | "waiting" | Error, asked, file };
}

describe("an update's two places", () => {
  it("names GitHub's copy of a release file on our host, and of nothing else", () => {
    expect(githubTwin(HOST)).toBe(GITHUB);
    expect(
      githubTwin(
        "https://downloads.getinfinitary.com/releases/v0.8.23-alpha.286/Infinitary-0.8.23-alpha.286-universal.zip",
      ),
    ).toBe(
      "https://github.com/infinitary-labs/infinitary-apps/releases/download/v0.8.23-alpha.286/Infinitary-0.8.23-alpha.286-universal.zip",
    );
    for (const other of [
      "https://downloads.getinfinitary.com/feeds/alpha-mac.yml",
      "https://downloads.getinfinitary.com/feeds/versions/0.8.22.json",
      `https://downloads.getinfinitary.com/releases/v0.8.22/../../${NAME}`,
      `https://downloads.getinfinitary.com.example.com/releases/v0.8.22/${NAME}`,
      `https://example.com/releases/v0.8.22/${NAME}`,
      `${HOST}?from=elsewhere`,
    ])
      expect(githubTwin(other), other).toBeNull();
  });

  it("leaves a crawl after 30 seconds and one 2 MB test, and keeps GitHub's file", async () => {
    const run = await update({ host: ["crawls"], github: ["whole"] });
    expect(run.outcome).toBe("kept");
    expect(readFileSync(run.file).equals(FILE)).toBe(true);
    // 2 MB at 1 MB a second, while our host's download goes on.
    expect(run.asked).toEqual(["0s host", "30s github bytes=0-1999999", "32s github"]);
  });

  it.each(["unreachable", "refuses", "breaks off"] as const)(
    "goes to GitHub at once, with no test, when our host is or does this: %s",
    async (how) => {
      const run = await update({ host: [how], github: ["whole"] });
      expect(run.outcome).toBe("kept");
      expect(run.asked).toEqual(["0s host", "0s github"]);
    },
  );

  it("stays when GitHub is not 3 times faster, and tests again ten minutes later", async () => {
    // Our host sends 400 bytes a second, so 1,200 is where moving begins.
    const run = await update({
      host: ["crawls"],
      github: ["whole"],
      speeds: { github: 1_100 },
      limitSeconds: 700,
    });
    // The first test ends at its 15 second limit, 600 seconds before the next.
    expect(run.asked).toEqual([
      "0s host",
      "30s github bytes=0-1999999",
      "645s github bytes=0-1999999",
    ]);
    expect(run.outcome).toBe("waiting");
  });

  it("goes back to our host when GitHub's copy fails after a crawl, and tests no more", async () => {
    const run = await update({ host: ["crawls", "whole"], github: ["altered"] });
    expect(run.outcome).toBe("kept");
    expect(run.asked).toEqual(["0s host", "30s github bytes=0-1999999", "32s github", "32s host"]);
  });

  it("says our host's own failure when GitHub fails too", async () => {
    const run = await update({ host: ["refuses"], github: ["unreachable"] });
    expect(String(run.outcome)).toContain("503");
    expect(run.asked).toEqual(["0s host", "0s github"]);
  });

  it("tries no other place when this computer cannot write the file", async () => {
    const asked: string[] = [];
    const nowhere = join(scratchDir("inf-update-source-"), "missing", NAME);
    vi.useRealTimers();
    await expect(
      downloadUpdate(
        (async (input: string) => {
          asked.push(input);
          return new Response(new Uint8Array(FILE));
        }) as unknown as typeof fetch,
        { url: HOST, sha256: SHA256 },
        nowhere,
      ),
    ).rejects.toThrow();
    expect(asked).toEqual([HOST]);
  });
});

describe("whether moving is worth it", () => {
  const total = 450_000_000;
  it.each([
    { what: "exactly 3 times faster", speed: 100_000, otherSpeed: 300_000, bytes: 0, moves: true },
    { what: "just under 3 times", speed: 100_000, otherSpeed: 299_999, bytes: 0, moves: false },
    { what: "neither moving", speed: 0, otherSpeed: 0, bytes: 0, moves: false },
    { what: "only ours stopped", speed: 0, otherSpeed: 1, bytes: 440_000_000, moves: true },
    // 300 MB from GitHub at 300 KB/s takes longer than the last 100 MB here.
    {
      what: "nearly done here",
      speed: 100_000,
      otherSpeed: 300_000,
      bytes: 350_000_000,
      moves: false,
    },
  ])("$what: $moves", ({ speed, otherSpeed, bytes, moves }) => {
    expect(worthMoving({ speed, otherSpeed, received: { bytes, total } })).toBe(moves);
  });
});

// Every way our host, GitHub and our host again can answer, with the place
// tested fast or slow, for the first 50 seconds.
describe("whichever place sends it, only the published file is kept", () => {
  it("in every combination of answers", async () => {
    let tried = 0;
    let kept = 0;
    for (const host of ANSWERS)
      for (const github of ANSWERS)
        for (const again of ANSWERS)
          for (const speed of [1_000_000, 1_000]) {
            const run = await update({
              host: [host, again],
              github: [github],
              speeds: { github: speed, host: speed },
              limitSeconds: 50,
            });
            const which = `${host}, ${github}, ${again}, ${speed}`;
            tried++;
            if (run.outcome === "kept") {
              kept++;
              expect(readFileSync(run.file).equals(FILE), which).toBe(true);
            } else if (run.outcome !== "waiting") expect(existsSync(run.file), which).toBe(false);
          }
    expect(tried).toBe(7 * 7 * 7 * 2);
    // Worked out from the rule, by our host's first answer:
    // whole: all 98.
    // unreachable, refuses or breaks off: 14 each with GitHub whole, and back to a whole host
    //   from a GitHub that crawls (1, when the test is fast) or stalls (2).
    // crawls: with a fast test, 7 with GitHub whole and 4 back from a GitHub that fails.
    // stalls: the same 11, whether the test is fast or slow.
    // altered: none.
    expect(kept).toBe(98 + 3 * (14 + 1 + 2) + 11 + 2 * 11);
  }, 60_000);
});

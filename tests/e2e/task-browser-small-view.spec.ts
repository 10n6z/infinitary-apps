import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { claimLink } from "@core/devices/dial";
import { expect, test } from "@playwright/test";
import type { TaskBrowserFrame } from "@shared/taskBrowser";
import type { TaskDetail } from "@shared/tasks";
import { type ConnectionClient, connectClient } from "../helpers/connectionClient";
import { launchApp } from "./launch";
import { SPAWN_PROMPT_MARKER } from "./mockProvider";
import { promptInput } from "./prompt";
import {
  TASK_BROWSER_READY_WORDS,
  TASK_BROWSER_WATCH_MARKER,
  taskBrowserJourneys,
} from "./scenarios/taskBrowserJourneys";
import { closeSite } from "./taskBrowser";

/**
 * A paired phone watches a task's browser (docs/task-browser.md, "Pictures
 * for a small view"; outside request #1382's approved plan, part 1). The
 * phone is a device that knows only the published wire, since the phone
 * apps' own screens for it are a later part.
 */

/** What the captain pastes in the sign-in's password field: no message may ever hold it. */
const PASSWORD = "correct-horse-battery";
const FIELD_NAME = "vault-secret";
const FIELD_LABEL = "Your vault password";

/** The crewmate's page: its form, beside words that repaint with every frame. */
const REPAINTS = `<!doctype html><title>Sign up</title><h1 id="tick"></h1>
<label>Name <input id="name"></label><button id="send">Send</button>
<p>${TASK_BROWSER_READY_WORDS}</p><p id="out"></p><script>
document.getElementById("send").onclick = () => { document.getElementById("out").textContent = "Thanks, " + document.getElementById("name").value; };
let n = 0; (function tick() { document.getElementById("tick").textContent = "Drawn " + n++; requestAnimationFrame(tick); })();
</script>`;
const PASSWORD_FIELD = `<!doctype html><title>Password</title><style>body{margin:0}input{display:block;box-sizing:border-box;border:0;padding:0;margin:20px 0 0 30px;width:200px;height:40px}</style><input type="password" name="${FIELD_NAME}" aria-label="${FIELD_LABEL}">`;

const serve = async (page: (path: string) => string): Promise<{ server: Server; port: number }> => {
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(page(request.url ?? "/"));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: (server.address() as AddressInfo).port };
};

const pictures = (client: ConnectionClient): TaskBrowserFrame[] =>
  client.lives
    .filter((live) => live.channel === "inf:browser:frame")
    .map((live) => live.payload as TaskBrowserFrame);

test("a paired phone gets at most ten pictures a second, and a password field in another site's frame by its kind alone", async () => {
  const crew = await serve((path) => (path === "/password" ? PASSWORD_FIELD : REPAINTS));
  const signIn = await serve(
    () =>
      // biome-ignore lint/plugin/e2e-frame-door: the site's own frame is this journey's subject, read by the task's browser, never by the spec.
      `<!doctype html><title>Sign in</title><style>body{margin:0}iframe{display:block;margin-top:100px;border:0;width:400px;height:200px}</style><iframe src="http://127.0.0.1:${crew.port}/password"></iframe>`,
  );
  const app = await launchApp({ withMockProvider: true, scenarios: [taskBrowserJourneys] });
  const clients: ConnectionClient[] = [];
  try {
    const { page } = app;
    const join = async (name: string, system: "ios" | "android") => {
      const { link } = await page.evaluate(() => window.infinitary.devices.invite({ kind: "mac" }));
      const client = await connectClient(await claimLink(link, { kind: "mac", name, system }), {
        system: { system },
        changes: ["paced-browser-pictures"],
      });
      clients.push(client);
      return client;
    };
    const title = `${TASK_BROWSER_WATCH_MARKER}http://127.0.0.1:${crew.port}/ as Sam`;
    const detail = (): Promise<TaskDetail | null> =>
      page.evaluate(async (wanted) => {
        const row = (await window.infinitary.tasks.board()).tasks.find(
          (task) => task.title === wanted,
        );
        return row ? window.infinitary.tasks.detail(row.id) : null;
      }, title);
    await promptInput(page).fill(`${SPAWN_PROMPT_MARKER} ${title}`);
    await promptInput(page).press("Enter");
    await expect
      .poll(async () => (await detail())?.browser?.state, { timeout: 60_000 })
      .toBe("open");
    const task = (await detail()) as TaskDetail;

    const phone = await join("Test iPhone", "ios");
    const other = await join("Test Pixel", "android");
    expect(phone.welcome.changes).toContain("paced-browser-pictures");

    await test.step("a page that repaints reaches the phone at most ten times a second", async () => {
      const began = performance.now();
      await other.invoke("inf:browser:watch", [task.id]);
      await phone.invoke("inf:browser:watch", [task.id, { everyMs: 100, still: true }]);
      await expect.poll(() => pictures(phone).length, { timeout: 30_000 }).toBeGreaterThan(20);
      const [count, took] = [pictures(phone).length, performance.now() - began];
      // The first comes at once, and each after it no sooner than 100 ms.
      expect(count).toBeLessThanOrEqual(1 + took / 100);
      expect(new Set(pictures(phone).map((frame) => frame.data)).size).toBe(count);
      expect(pictures(other).length).toBeGreaterThan(0);
      expect(pictures(other).some((frame) => "field" in frame || "sharp" in frame)).toBe(false);
    });

    await test.step("the captain's password field in another site's frame is told by its kind and box", async () => {
      // The crewmate's turn ends with its report, so the page is the captain's to take.
      const handle = async () => {
        const browser = (await detail())?.browser;
        if (browser?.state !== "open" || !browser.session || !browser.generation)
          throw new Error("the task's browser is not open");
        return { session: browser.session, generation: browser.generation };
      };
      await expect
        .poll(async () => (await phone.invoke("inf:browser:take", [task.id, await handle()])).ok, {
          timeout: 30_000,
        })
        .toBe(true);
      const input = async (
        ...given: Parameters<typeof phone.invoke<"inf:browser:input">>[1]
      ): Promise<void> => {
        expect(await phone.invoke("inf:browser:input", given)).toMatchObject({ ok: true });
      };
      await input(task.id, { kind: "open", url: `http://localhost:${signIn.port}/` });
      await expect
        .poll(async () => {
          const browser = (await detail())?.browser;
          return browser?.state === "open" ? browser.title : "";
        })
        .toBe("Sign in");
      const at = { x: 130, y: 140, modifiers: 0 };
      // A press on a frame still loading reaches no field, so the captain presses again.
      await expect(async () => {
        await input(task.id, {
          kind: "pointer",
          type: "move",
          ...at,
          button: "none",
          clickCount: 0,
        });
        for (const type of ["down", "up"] as const)
          await input(task.id, { kind: "pointer", type, ...at, button: "left", clickCount: 1 });
        await expect
          .poll(() => pictures(phone).at(-1)?.field, { timeout: 2_000 })
          .toEqual({ kind: "password", box: { x: 30, y: 120, width: 200, height: 40 } });
      }).toPass({ timeout: 30_000 });
      const before = pictures(phone).length;
      const paste = { kind: "key", key: "v", code: "KeyV", keyCode: 86, modifiers: 4 } as const;
      await input(task.id, { ...paste, type: "down", command: "paste", clipboard: PASSWORD });
      await input(task.id, { ...paste, type: "up" });
      await expect.poll(() => pictures(phone).length).toBeGreaterThan(before);
      expect(pictures(phone).at(-1)?.field?.kind).toBe("password");
      const told = JSON.stringify([phone.lives, phone.pushes, other.lives, await detail()]);
      for (const secret of [PASSWORD, FIELD_NAME, FIELD_LABEL]) expect(told).not.toContain(secret);
    });
  } finally {
    for (const client of clients) await client.close();
    await app.close();
    await closeSite(crew.server);
    await closeSite(signIn.server);
  }
});

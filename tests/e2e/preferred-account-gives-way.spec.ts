import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { TaskStore } from "../../src/core/storage/taskRecords";
import * as m from "../../src/shared/i18n/messages.generated";
import { scratchDir } from "../helpers/scratchDirs";
import {
  CLAUDE_CREW_ACCOUNT,
  FIRSTMATE_MODEL_KEY,
  launchClaudeCrew,
  type OtherClaude,
} from "./claudeCrew";
import type { LaunchedApp } from "./launch";
import { MOCK_KEY_PROVIDER_ID } from "./mockModels";
import { type MockProviderServer, SPAWN_PROMPT_MARKER, startMockProvider } from "./mockProvider";
import { regionShot } from "./pictures";
import { activityFrame, feedLine } from "./rails";
import { readSavedData } from "./savedData";

/**
 * #921: with the Claude account set to Prefer for crew work nearly spent and
 * the other Claude account nearly full, crew work stays on Claude, on the
 * fuller account, rather than going to another provider; Activity names both
 * accounts once as the switch starts, not per task nor after a restart
 * (docs/quota.md, "Which account serves").
 */

const FULLER: OtherClaude = { id: "acct_claude_second", label: "Personal B", percentRemaining: 94 };
const LINE = m.crewmatePreferredPassedOver({
  from: "Personal",
  to: FULLER.label,
  provider: "Claude",
  floor: "10",
});

let launched: LaunchedApp | undefined;
let mockProvider: MockProviderServer | undefined;

test.afterEach(async () => {
  await launched?.close();
  launched = undefined;
  await mockProvider?.close();
  mockProvider = undefined;
});

/** Asks for a task and reads what its start chose, once it has. */
async function startTask(app: LaunchedApp, title: string) {
  const input = app.page.getByRole("textbox", { name: "Task prompt" });
  await expect(input).toBeEnabled({ timeout: 30_000 });
  await input.click();
  await input.fill(`${SPAWN_PROMPT_MARKER} ${title}`);
  await input.press("Enter");
  const chosen = async () => {
    const id = await app.page.evaluate(
      async (wanted) =>
        (await window.infinitary.tasks.board()).tasks.find((task) => task.title === wanted)?.id,
      title,
    );
    const task = id ? readSavedData(app.userDataDir, (db) => new TaskStore(db).get(id)) : undefined;
    return task?.accountId ? { accountId: task.accountId, model: task.model } : null;
  };
  await expect.poll(chosen, { timeout: 45_000 }).not.toBeNull();
  return chosen();
}

const shown = (page: Page) => feedLine(page, LINE);

test("crew work leaves a nearly spent preferred Claude account for the fuller one, and Activity says so once", async () => {
  test.setTimeout(3 * 60_000);
  mockProvider = await startMockProvider();
  const homeDir = scratchDir("infinitary-e2e-preferred-home-");
  const launch = (userDataDir?: string) =>
    launchClaudeCrew({
      ...(userDataDir ? { userDataDir } : {}),
      homeDir,
      reuseMockProvider: mockProvider as MockProviderServer,
      allowance: { percentRemaining: 5 },
      otherClaude: FULLER,
      // The other provider the work left for: OpenRouter's model, with room.
      catalog: [
        {
          provider: MOCK_KEY_PROVIDER_ID,
          id: FIRSTMATE_MODEL_KEY.slice(MOCK_KEY_PROVIDER_ID.length + 1),
          label: "OpenAI: GPT Luna Latest",
          effectivePercentRemaining: 50,
        },
      ],
    });
  const onFuller = {
    accountId: FULLER.id,
    model: expect.stringMatching(/^anthropic-claude\//),
  };

  launched = await launch();
  const { userDataDir } = launched;
  expect(await startTask(launched, "Oil the capstan")).toEqual(onFuller);
  // The start's own account decision says why the preferred account was passed over.
  const reasons = readSavedData(userDataDir, (db) =>
    (
      db
        .prepare("SELECT reasons_json FROM decisions WHERE kind = 'account' AND account_id = ?")
        .all(FULLER.id) as { reasons_json: string }[]
    ).flatMap((row) => JSON.parse(row.reasons_json) as string[]),
  );
  expect(reasons).toContain(
    "pin Personal is nearly spent (5% left); giving way to an account with more",
  );
  await expect(shown(launched.page)).toHaveCount(1);
  expect(await startTask(launched, "Coil the mooring lines")).toEqual(onFuller);
  await expect(shown(launched.page)).toHaveCount(1);
  const evidence = process.env.FM_TASK_EVIDENCE;
  if (evidence)
    await regionShot(
      activityFrame(launched.page).locator("body"),
      join(evidence, "activity-after.png"),
    );
  await launched.close();

  launched = await launch(userDataDir);
  expect(await startTask(launched, "Polish the binnacle")).toEqual(onFuller);
  await expect(shown(launched.page)).toHaveCount(1);
  // The preferred account is still the captain's own pick: only new work passes over it.
  const accounts = await launched.page.evaluate(() => window.infinitary.accounts.list());
  expect(accounts.find((account) => account.id === CLAUDE_CREW_ACCOUNT)?.pinned).toBe(true);
});

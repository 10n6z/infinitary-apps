import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { YOUR_PANELS_WORDS } from "../../src/renderer/src/settings/generalWords";
import {
  INTEGRATION_APPROVAL_WORDS,
  INTEGRATION_RULE_WORDS,
  integrationApprovalTitle,
} from "../../src/shared/integrations";
import { scratchDir } from "../helpers/scratchDirs";
import { cardBody, panelBody } from "./frames";
import { type LaunchedApp, launchApp } from "./launch";
import { resizeWindow } from "./layout";
import { seedPersonalWorkspace } from "./personalFixtures";
import { heroShot, regionShot } from "./pictures";
import { promptInput } from "./prompt";
import {
  MEAL,
  MEALS_REASON,
  type MealsAsk,
  type MealsSeen,
  panelOffers,
} from "./scenarios/panelOffers";
import { settingRow, settingsSection } from "./settings";
import { showCard, shownCard } from "./stack";
import { pressKey, runFromSearch } from "./windowKeys";

/**
 * What a person's own panel offers the crew (the approved plan's part "the
 * crew can use what a panel offers"; docs/integrations.md, "A panel's own
 * actions").
 *
 * - Promised result: the first mate finds the panel where integrations are
 *   listed, with only the actions its manifest offers; a change waits on the
 *   app's approval card, and Only this time runs it in the panel, which
 *   redraws; a read set to Always allowed in Settings runs with no card
 *   while the change still asks; an action not offered, an input that does
 *   not fit and a panel that is off are refused, ask nothing and change
 *   nothing.
 * - Data: the Meals fixture panel, which offers `add_meal` and `list_meals`
 *   and keeps `clear_week` to itself.
 * - Completion signal: the app's answers to the scripted first mate, the
 *   cards kept, and the day's line drawn in the panel.
 * - Platform prerequisites: none beyond the hermetic launcher.
 * - Shared resources: none.
 */

const PANEL = "meals";
const FIXTURE = join(process.cwd(), "tests", "fixtures", "personal-offers", PANEL);
const ADD_TITLE = integrationApprovalTitle("Add meal", "Meals");

let launched: LaunchedApp | undefined;
test.afterEach(async () => {
  await launched?.close();
  launched = undefined;
});

async function withMeals() {
  const userDataDir = scratchDir("infinitary-panel-offers-");
  seedPersonalWorkspace(userDataDir, FIXTURE, PANEL);
  const seen: MealsSeen = {};
  launched = await launchApp({
    userDataDir,
    withMockProvider: true,
    scenarios: [panelOffers(seen)],
  });
  const { app, page } = launched;
  if (process.env.INFINITARY_TASK_EVIDENCE_DIR)
    await resizeWindow(app, page, { width: 1280, height: 800 });
  const day = panelBody(page, PANEL).locator(`[data-fixture-day="${MEAL.day}"]`);
  await expect(day).toContainText("–", { timeout: 60_000 });
  /** Say it, and every answer the app gave the first mate's calls for it. */
  const ask = async (words: MealsAsk): Promise<string[]> => {
    const input = promptInput(page);
    await input.click();
    await input.fill(words);
    await input.press("Enter");
    await expect.poll(() => seen[words]?.length ?? 0, { timeout: 60_000 }).toBeGreaterThan(0);
    return seen[words] ?? [];
  };
  return { app, page, day, ask };
}

const approvals = (page: Page) =>
  page.evaluate(
    async (wanted) =>
      (await window.infinitary.cards.list()).filter((card) => card.title === wanted).length,
    ADD_TITLE,
  );

async function allowOnce(page: Page): Promise<void> {
  await expect.poll(() => approvals(page), { timeout: 30_000 }).toBe(1);
  await showCard(page, ADD_TITLE);
  const once = { name: INTEGRATION_APPROVAL_WORDS.once, exact: true };
  await pressKey(shownCard(page, ADD_TITLE).getByRole("button", once), "Enter");
}

async function shot(page: Page, name: string, region = shownCard(page, ADD_TITLE)) {
  const dir = process.env.INFINITARY_TASK_EVIDENCE_DIR;
  if (dir) await regionShot(region, join(dir, name));
}

test("the first mate finds a panel's offered actions, and an approved change redraws the panel", async () => {
  const { app, page, day, ask } = await withMeals();
  const [listed = "", shown = "", held = ""] = await ask(
    "put leek soup on Tuesday in my meals panel",
  );
  expect(listed).toContain('"Meals"');
  expect(shown).toContain('"add_meal"');
  expect(shown).toContain('"list_meals"');
  expect(shown).not.toContain("clear_week");
  expect(held).not.toContain(`${MEAL.day}: ${MEAL.meal}`);

  await expect.poll(() => approvals(page), { timeout: 30_000 }).toBe(1);
  await showCard(page, ADD_TITLE);
  const body = cardBody(page, ADD_TITLE).locator("body");
  await expect(body).toContainText(MEALS_REASON);
  await expect(body).toContainText(MEAL.meal);
  await expect(day).toContainText("–");
  await shot(page, "approval-card.png");

  await allowOnce(page);
  await expect(day).toContainText(MEAL.meal, { timeout: 30_000 });
  await expect.poll(() => approvals(page)).toBe(0);
  const panel = page.locator(`[data-side-panel="${PANEL}"]`);
  await shot(page, "panel-after-approval.png", panel);
  if (process.env.INFINITARY_TASK_EVIDENCE_DIR)
    await heroShot(app, page, { region: panel, name: "crew-uses-panel-actions" });
});

test("an offered read set to Always allowed runs with no card, while the change still asks", async () => {
  const { app, page, day, ask } = await withMeals();
  await runFromSearch(app, page, "settings.integrations");
  const tab = settingsSection(page, "integrations");
  const row = tab.locator(`[data-integration-row="panel-${PANEL}"]`);
  const toggle = tab.locator(`[data-integration-toggle="panel-${PANEL}"]`);
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await pressKey(toggle, "Enter");
  const rule = (action: string) =>
    tab.locator(`[data-integration-action="${action}"] [data-integration-rule]`);
  for (const action of ["add_meal", "list_meals"])
    await expect(rule(action), action).toHaveText(INTEGRATION_RULE_WORDS.ask);
  await pressKey(rule("list_meals"), "Enter");
  await expect(rule("list_meals")).toHaveText(INTEGRATION_RULE_WORDS.allow);
  await expect(rule("add_meal")).toHaveText(INTEGRATION_RULE_WORDS.ask);
  await shot(page, "settings-row.png", row);
  await page.keyboard.press("Escape");

  await ask("swap Tuesday for a roast");
  await allowOnce(page);
  await expect(day).toContainText("Roast", { timeout: 30_000 });

  const cards = await page.evaluate(async () => (await window.infinitary.cards.list()).length);
  const [answer = ""] = await ask("read me this week's meals");
  expect(answer).toContain('{"Tuesday":"Roast"}');
  expect(await page.evaluate(async () => (await window.infinitary.cards.list()).length)).toBe(
    cards,
  );
});

test("a call to what is not offered, an unfit input and a panel that is off are refused and change nothing", async () => {
  const { page, day, ask } = await withMeals();
  await ask("swap Tuesday for a roast");
  await allowOnce(page);
  await expect(day).toContainText("Roast", { timeout: 30_000 });
  await expect.poll(() => approvals(page)).toBe(0);

  const [unoffered = "", unfit = ""] = await ask("clear the week and add a meal with no day");
  expect(unoffered).toContain(
    'Meals has no action "clear_week". Its actions: add_meal, list_meals.',
  );
  expect(unfit).toContain("day");
  expect(await approvals(page)).toBe(0);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const panels = settingRow(page, "your-panels").getByRole("switch", {
    name: YOUR_PANELS_WORDS.title,
  });
  await pressKey(panels, " ");
  await expect(panels).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
  const [off = ""] = await ask("read the meals while my panels are off");
  expect(off).toContain("the captain's panels are turned off");
  expect(await approvals(page)).toBe(0);

  await page.evaluate(() => window.infinitary.settings.setPanels(true));
  await expect(day).toContainText("Roast", { timeout: 60_000 });
});

import { NOTICE_ACCEPTED } from "@shared/integrations";
import { fencedSpans } from "@shared/outsideData";
import { afterEach, describe, expect, it } from "vitest";
import { type GoogleWorld, googleWorld } from "../../../../../tests/helpers/googleWorld";

/**
 * Issue #3301: Gmail's server turned a website's name into a Google
 * redirect link as it stored an email, and nobody heard of it. When the
 * draft is not the email as approved, nothing is sent, and the crewmate and
 * the captain hear which words changed and where the draft is; saving a
 * draft answers with the same comparison. Which drafts pass is
 * draftCheck.test.ts's, and every order of questions, restarts and edits is
 * gmailSends.bounded.test.ts's.
 */

const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const run of cleanup.splice(0).reverse()) await run();
});

const EMAIL = {
  to: ["Lena Ortiz <lena@ortiz-studio.com>"],
  subject: "Our DNS settings",
  body: "Hi Lena,\n\nPlease type ada-park.com into the form.\n\nAda",
};
const REDIRECT =
  /https:\/\/www\.google\.com\/url\?q=http:\/\/ada-park\.com&source=gmail&ust=\d{16}&sa=E/;

async function signedIn(): Promise<GoogleWorld> {
  const world = await googleWorld(cleanup);
  await world.integrations.signIn("google", NOTICE_ACCEPTED);
  return world;
}

const call = (world: GoogleWorld, action: string, input: unknown) =>
  world.integrations
    .forTask("task-1")
    .call("Google", action, input, undefined, "To help Lena set up the site.");

/** The captain's click on the waiting card. */
const click = (world: GoogleWorld, choice: "once" | "always") => {
  const ask = world.tasks.get("task-1")?.delivery?.writeAsks?.find((kept) => !kept.sentAt);
  return world.integrations.sendAsk("task-1", ask?.id ?? "", choice);
};

const timeline = (world: GoogleWorld) => world.tasks.timeline("task-1").map((event) => event.text);

/** Every span of Google's words in a text, and what the app says around them. */
const told = (text: string) => ({
  quoted: fencedSpans(text).map((span) => span.words),
  own: text.slice(0, fencedSpans(text)[0]?.start),
});

describe("an email Gmail's server changed", () => {
  it("is not sent on the captain's click, which hears the words that changed and where the draft is", async () => {
    const world = await signedIn();
    await call(world, "send_message", EMAIL);
    const { outcome } = await click(world, "once");

    expect(world.google.sent).toEqual([]);
    const [draft] = world.google.held.values();
    const why = outcome.kind === "refused" ? outcome.why : outcome.kind;
    expect(told(why)).toEqual({
      own: `Gmail holds this email with "ada-park.com" changed, so the app did not send it. It is a draft at https://mail.google.com/mail/u/0/#drafts/${draft?.messageId}: the captain can correct it in Gmail and send it from there. Gmail put other words in their place: `,
      quoted: [expect.stringMatching(REDIRECT)],
    });
  });

  it("is not sent under Always allow either, and the task's timeline tells the captain what the crewmate hears", async () => {
    const world = await signedIn();
    world.google.knobs.keepsLinks = true;
    await call(world, "send_message", EMAIL);
    expect((await click(world, "always")).outcome).toEqual({ kind: "ran" });
    expect(world.google.sent).toHaveLength(1);

    world.google.knobs.keepsLinks = false;
    const answer = await call(world, "send_message", EMAIL);
    expect(world.google.sent).toHaveLength(1);
    expect(answer.refused).toBe("refused");
    expect(told(answer.text).own).toContain('Gmail holds this email with "ada-park.com" changed');
    const [draft] = world.google.held.values();
    expect(timeline(world).at(-1)).toBe(
      `Google's send_message sent nothing: Gmail holds this email with "ada-park.com" changed, so the app did not send it. It is a draft at https://mail.google.com/mail/u/0/#drafts/${draft?.messageId}: the captain can correct it in Gmail and send it from there. Gmail put other words in their place.`,
    );
  });

  it("is refused as unsent when Gmail took its draft and then dropped the connection", async () => {
    const world = await signedIn();
    await call(world, "send_message", EMAIL);
    world.google.knobs.afterTaking.push("drop");
    const { outcome } = await click(world, "once");
    expect(world.google.sent).toEqual([]);
    expect(outcome).toEqual({
      kind: "refused",
      why: expect.stringContaining("Nothing was sent."),
    });
  });

  it("answers a saved draft with the words Gmail changed, and says so when it changed none", async () => {
    const world = await signedIn();
    // Google's own rule decides a draft's question, and it asks none for the person's own draft.
    const save = async (keepsLinks: boolean) => {
      world.google.knobs.keepsLinks = keepsLinks;
      const { text } = await call(world, "draft_message", EMAIL);
      return JSON.parse(told(text).quoted[0] ?? "") as Record<string, unknown>;
    };
    expect(await save(false)).toMatchObject({
      as_written: false,
      url: expect.stringMatching(
        /^https:\/\/mail\.google\.com\/mail\/u\/0\/#drafts\/[0-9a-f]{16}$/,
      ),
      changed: [
        { where: "text", approved: "ada-park.com", gmail_holds: expect.stringMatching(REDIRECT) },
      ],
    });
    const kept = await save(true);
    expect(kept).toMatchObject({ as_written: true });
    expect(kept).not.toHaveProperty("changed");
  });
});

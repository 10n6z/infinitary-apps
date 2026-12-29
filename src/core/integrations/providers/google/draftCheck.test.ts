import { describe, expect, it } from "vitest";
import { gmailStores } from "../../../../../tests/helpers/googleMcpStandIn";
import { type ApprovedEmail, checkDraft, type DraftCheck, type GmailDraft } from "./draftCheck";

/**
 * Issue #3301: an email the captain approved arrived with each website's
 * name turned into a Google redirect link. The rule: the draft Gmail holds
 * passes only when it has the approved recipients, subject and text, and
 * its HTML part, the one most readers see, holds no address the approved
 * text does not.
 *
 * The stored drafts are what Gmail's users published of theirs
 * (google/mcp#69, anthropics/claude-code#66010, #94247 and #119768), as
 * the stand-in writes them (`gmailStores`).
 */

const NOW = Date.UTC(2026, 9, 22, 16);

const LENA = {
  from: "Lena Ortiz <lena@ortiz-studio.com>",
  internalDate: Date.UTC(2026, 9, 21, 9, 12),
  text: "Hi Ada,\n\nThe invoice is at https://ortiz-studio.com/invoices/2214.\n\nLena",
  html: '<div>Hi Ada,<br><br>The invoice is at <a href="https://ortiz-studio.com/invoices/2214">our site</a>.<br><img src="https://ortiz-studio.com/logo.png"><br>Lena</div>',
};

type Stores = { keepsLinks: boolean; quotes?: typeof LENA };

/** The draft Gmail holds after it is handed this email. */
function held(email: ApprovedEmail, stores: Stores): GmailDraft {
  const { text, html } = gmailStores(email.body, { now: NOW, ...stores });
  return {
    ...(email.subject === undefined ? {} : { subject: email.subject }),
    toRecipients: [...email.to],
    ...(email.cc ? { ccRecipients: [...email.cc] } : {}),
    plaintextBody: text,
    htmlBody: html,
  };
}

const PAID: ApprovedEmail = {
  to: ["lena@ortiz-studio.com"],
  subject: "Paid: invoice 2214",
  body: "Hi Lena,\n\nPaid today. The receipt is on ada-park.com, and the gallery at https://ada-park.com/oct?set=2.\n\nAda",
  reply: false,
};

describe("the draft Gmail holds against the email as approved", () => {
  it("names each website's name Gmail turned into a redirect link, with what stands there now", () => {
    const { changes } = checkDraft(PAID, held(PAID, { keepsLinks: false }));
    expect(changes).toEqual([
      {
        where: "text",
        approved: "ada-park.com,",
        stored:
          "https://www.google.com/url?q=http://ada-park.com&source=gmail&ust=1792771200000000&sa=E,",
      },
      {
        where: "text",
        approved: "https://ada-park.com/oct?set=2.",
        stored:
          "https://www.google.com/url?q=https://ada-park.com/oct?set%3D2&source=gmail&ust=1792771200000000&sa=E.",
      },
    ]);
  });

  it("names a link changed in the HTML part alone, where the plain text still reads as approved", () => {
    const { htmlBody } = held(PAID, { keepsLinks: false });
    const draft = { ...held(PAID, { keepsLinks: true }), htmlBody };
    expect(checkDraft(PAID, draft).changes.map(({ where, stored }) => [where, stored])).toEqual([
      [
        "link",
        "https://www.google.com/url?q=http://ada-park.com&source=gmail&ust=1792771200000000&sa=E",
      ],
      [
        "link",
        "https://www.google.com/url?q=https://ada-park.com/oct?set%3D2&source=gmail&ust=1792771200000000&sa=E",
      ],
    ]);
  });

  it("lets a reply carry Gmail's quote of the mail it answers, and no other mail a quote", () => {
    const reply = { ...PAID, reply: true };
    const draft = held(reply, { keepsLinks: true, quotes: LENA });
    expect(checkDraft(reply, draft)).toEqual({ changes: [], quoted: true });
    expect(checkDraft(PAID, draft).changes).not.toEqual([]);
  });
});

/** mulberry32: the same draws on every run. */
function draws(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const below = (count: number) => Math.floor(next() * count);
  return { below, pick: <T>(from: readonly T[]) => from[below(from.length)] as T };
}

const LINES = [
  "Hi Lena,",
  "",
  "The October shoot is paid, all 1,240.50 of it.",
  "The receipt is on https://ada-park.com/receipts/2214?paid=yes&by=ada#total.",
  "My site is ada-park.com, and the gallery is at www.ada-park.com/gallery/oct/.",
  "(More on https://en.wikipedia.org/wiki/Mail_(armour).)",
  "Write to studio@ada-park.com or ada.park+mail@example.com, please.",
  "Grüße aus Zürich – 15 €, “zwei” & <drei> Bilder",
  "照片在 https://ada-park.com/照片，请看ada-park.com。",
  "صور الجلسة على ada-park.com الآن.",
  "The files are shoot.raw, notes.txt and v2.0.1.",
  "    indented, with trailing spaces   ",
  "On Tuesday, the client wrote:",
  "> it was late",
  "Shall we say 3 p.m.?",
  "Thanks,",
  "Ada",
];
/** Lines Gmail finds a website's name in. */
const LINKED = LINES.filter((line) => /ada-park\.com|wikipedia/.test(line.replace(/\S+@\S+/g, "")));

type Break = {
  name: string;
  /** It needs an email with a website's name in it. */
  linked?: true;
  change: (draft: GmailDraft, email: ApprovedEmail, draw: ReturnType<typeof draws>) => GmailDraft;
};

const rewritten = (email: ApprovedEmail) => held(email, { keepsLinks: false });

/** Every way a draft can stop being the email that was approved. */
const BREAKS: Break[] = [
  {
    name: "every link rewritten",
    linked: true,
    change: (draft, email) => ({ ...rewritten(email), subject: draft.subject }),
  },
  {
    name: "links rewritten in the plain part",
    linked: true,
    change: (draft, email) => ({ ...draft, plaintextBody: rewritten(email).plaintextBody }),
  },
  {
    name: "links rewritten in the HTML part",
    linked: true,
    change: (draft, email) => ({ ...draft, htmlBody: rewritten(email).htmlBody }),
  },
  {
    name: "a link that opens another page under the same words",
    linked: true,
    change: (draft) => ({
      ...draft,
      htmlBody: draft.htmlBody?.replace(/href="https?:/, 'href="https://redirect.example/?to='),
    }),
  },
  {
    name: "a picture loaded from elsewhere",
    change: (draft) => ({
      ...draft,
      htmlBody: `<img src="https://pixel.example/open.gif">${draft.htmlBody}`,
    }),
  },
  {
    name: "a word changed",
    change: (draft, email, draw) => {
      const words = email.body.split(/(\s+)/);
      const at = draw.pick(words.flatMap((word, index) => (/\S/.test(word) ? [index] : [])));
      words[at] = `${words[at]}x`;
      return {
        ...draft,
        plaintextBody: draft.plaintextBody?.replace(email.body, () => words.join("")),
      };
    },
  },
  {
    name: "a line gone",
    change: (draft, email, draw) => {
      const lines = email.body.split("\n");
      lines.splice(draw.pick(lines.flatMap((line, at) => (line.trim() ? [at] : []))), 1);
      return {
        ...draft,
        plaintextBody: draft.plaintextBody?.replace(email.body, () => lines.join("\n")),
      };
    },
  },
  {
    name: "a line added under the text",
    change: (draft, email) => ({
      ...draft,
      plaintextBody: draft.plaintextBody?.replace(
        email.body,
        () => `${email.body}\nSent with a tool`,
      ),
    }),
  },
  {
    name: "another recipient",
    change: (draft) => ({
      ...draft,
      toRecipients: [...(draft.toRecipients ?? []), "someone@example.com"],
    }),
  },
  {
    name: "a hidden copy",
    change: (draft) => ({ ...draft, bccRecipients: ["someone@example.com"] }),
  },
  {
    name: "another subject",
    change: (draft) => ({ ...draft, subject: `Re: ${draft.subject ?? ""}` }),
  },
];

const SEED = 3301;
const CASES = 2_000;

describe("over generated emails", () => {
  const stores: Stores[] = [{ keepsLinks: true }, { keepsLinks: true, quotes: LENA }];
  const drawn = (draw: ReturnType<typeof draws>, linked: boolean, reply: boolean) => {
    const lines = Array.from({ length: 1 + draw.below(8) }, () => draw.pick(LINES));
    if (linked) lines.splice(draw.below(lines.length + 1), 0, draw.pick(LINKED));
    if (!lines.some((line) => line.trim())) lines.push("Ada");
    const email: ApprovedEmail = {
      to: ["lena@ortiz-studio.com", "sam.oyelaran@example.org"].slice(0, 1 + draw.below(2)),
      ...(draw.below(2) ? { cc: ["bo@example.net"] } : {}),
      ...(draw.below(4) ? { subject: "Paid: invoice 2214 ✓" } : {}),
      body: lines.join("\n") + draw.pick(["", "\n", "\n\n"]),
      reply,
    };
    return email;
  };
  const passes = ({ changes }: DraftCheck) => changes.length === 0;

  it(`passes each of ${CASES} emails Gmail stored as written, whatever ends its lines or names its recipients, with its quote under a reply`, () => {
    const draw = draws(SEED);
    const wrong: unknown[] = [];
    for (let n = 0; n < CASES; n += 1) {
      const quoting = stores[n % 2] as Stores;
      const email = drawn(draw, false, quoting.quotes !== undefined);
      const draft = held(email, quoting);
      // A real account stored an email without the spaces at its lines' ends and its last empty line.
      if (draw.below(2))
        draft.plaintextBody = draft.plaintextBody?.replace(/[^\S\n]+$/gm, "").trimEnd();
      if (draw.below(2)) draft.plaintextBody = draft.plaintextBody?.replace(/\n/g, "\r\n");
      // Google's reference reads its lists from the mail's headers, where a name can stand beside an address.
      if (draw.below(2))
        draft.toRecipients = draft.toRecipients?.map((address) => `"Ortiz, Lena" <${address}>`);
      const check = checkDraft(email, draft);
      if (!passes(check)) wrong.push({ email, changes: check.changes });
    }
    expect(wrong).toEqual([]);
  });

  it.each(BREAKS)(`never passes one of ${CASES} emails with $name`, ({ linked, change }) => {
    const draw = draws(SEED);
    const passed: unknown[] = [];
    for (let n = 0; n < CASES; n += 1) {
      const quoting = stores[n % 2] as Stores;
      const email = drawn(draw, linked === true, quoting.quotes !== undefined);
      const draft = change(held(email, quoting), email, draw);
      if (passes(checkDraft(email, draft))) passed.push({ email, draft });
    }
    expect(passed).toEqual([]);
  });
});

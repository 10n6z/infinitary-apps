import { entitiesRead, htmlAddresses, htmlText, withoutQuote } from "./mailHtml";

/**
 * Whether the draft Gmail holds is the email the person approved
 * (docs/integrations.md, "Google"). Gmail's MCP server writes the message
 * itself from the text it is handed: it can put its own redirect link in
 * place of a website's name (google/mcp#69), and it adds an HTML part, the
 * one most readers see. So the app reads the draft back and compares its
 * recipients, subject and plain text with the approved ones, and every
 * address in its HTML part with those the approved text holds.
 */

/** The email as it was approved. */
export type ApprovedEmail = {
  to: readonly string[];
  cc?: readonly string[];
  subject?: string;
  body: string;
  /** It answers a mail, whose quote Gmail may add under the text. */
  reply: boolean;
};

/** A draft as Gmail's get_draft answers it whole (`FULL_CONTENT`). */
export type GmailDraft = {
  subject?: string;
  toRecipients?: string[];
  ccRecipients?: string[];
  bccRecipients?: string[];
  plaintextBody?: string;
  htmlBody?: string;
};

/**
 * One difference: `approved` is the person's words, empty when Gmail only
 * added some, and `stored` is what the draft holds there, empty when they
 * are gone.
 */
export type DraftChange = {
  where: "to" | "cc" | "bcc" | "subject" | "text" | "spacing" | "link";
  approved: string;
  stored: string;
};

export type DraftCheck = {
  changes: DraftChange[];
  /** Gmail quoted the mail this one answers under the approved text. */
  quoted: boolean;
};

export function checkDraft(approved: ApprovedEmail, draft: GmailDraft): DraftCheck {
  const { own, quoted } = approved.reply
    ? withoutQuote(draft.htmlBody ?? "")
    : { own: draft.htmlBody ?? "", quoted: false };
  const changes: DraftChange[] = [
    ...listChange("to", approved.to, draft.toRecipients),
    ...listChange("cc", approved.cc, draft.ccRecipients),
    ...listChange("bcc", undefined, draft.bccRecipients),
    ...subjectChange(approved.subject, draft.subject),
    ...textChanges(approved.body, draft.plaintextBody ?? "", quoted),
  ];
  const told = changes.map((change) => change.stored).join("\n");
  const held = addressesHeld(approved.body);
  for (const address of new Set([
    ...htmlAddresses(own),
    ...webAddresses(entitiesRead(htmlText(own))),
  ]))
    if (!isHeld(address, held) && !told.includes(address))
      changes.push({ where: "link", approved: "", stored: address });
  return { changes, quoted };
}

/** An address without the name beside it: Ada Park <ada@example.com> is ada@example.com. */
export function plainAddress(address: string): string {
  return (/<([^<>]*)>\s*$/.exec(address)?.[1] ?? address).trim();
}

function listChange(
  where: "to" | "cc" | "bcc",
  approved: readonly string[] = [],
  stored: readonly string[] = [],
): DraftChange[] {
  const same = (list: readonly string[]) =>
    [...new Set(list.map((address) => plainAddress(address).toLowerCase()))].sort().join(", ");
  return same(approved) === same(stored)
    ? []
    : [{ where, approved: approved.join(", "), stored: stored.join(", ") }];
}

function subjectChange(approved = "", stored = ""): DraftChange[] {
  const spaced = (line: string) => line.replace(/\s+/g, " ").trim();
  return spaced(approved) === spaced(stored) ? [] : [{ where: "subject", approved, stored }];
}

/** A text's lines, however a mail ends them, with no spaces after a line and no empty lines at the end. */
function linesOf(text: string): string[] {
  const lines = text.split(/\r\n?|\n/).map((line) => line.trimEnd());
  while (lines.at(-1) === "") lines.pop();
  return lines;
}

/**
 * What the draft's plain text changed. A rewritten word keeps its line, so
 * the draft's first lines, as many as were approved, are the approved text;
 * lines after them are Gmail's quote of the answered mail when its HTML part
 * marks one (`quoted`) and a line that introduces it leads them.
 */
function textChanges(approved: string, stored: string, quoted: boolean): DraftChange[] {
  const wrote = linesOf(approved);
  const holds = linesOf(stored);
  const own = holds.slice(0, wrote.length);
  const after = holds.slice(wrote.length).join("\n").trim();
  if (after && !(quoted && /^[^\n]+(?:\n[^\n]+){0,2}[:：](?:\n|$)/.test(after)))
    return wordChanges(wrote.join("\n"), holds.join("\n"));
  return wordChanges(wrote.join("\n"), own.join("\n"));
}

/**
 * The words that differ, between the first and the last that do: word for
 * word when as many went in as came out, as when a link takes a name's
 * place, and as one passage otherwise.
 */
function wordChanges(approved: string, stored: string): DraftChange[] {
  if (approved === stored) return [];
  const wrote = approved.split(/\s+/).filter(Boolean);
  const holds = stored.split(/\s+/).filter(Boolean);
  let start = 0;
  while (start < wrote.length && start < holds.length && wrote[start] === holds[start]) start += 1;
  let end = 0;
  while (
    end < Math.min(wrote.length, holds.length) - start &&
    wrote[wrote.length - 1 - end] === holds[holds.length - 1 - end]
  )
    end += 1;
  const before = wrote.slice(start, wrote.length - end);
  const after = holds.slice(start, holds.length - end);
  // The same words on other lines, or spaced otherwise.
  if (before.length === 0 && after.length === 0)
    return [{ where: "spacing", approved: "", stored: "" }];
  if (before.length !== after.length)
    return [{ where: "text", approved: before.join(" "), stored: after.join(" ") }];
  return before.flatMap((word, index) =>
    word === after[index] ? [] : [{ where: "text", approved: word, stored: after[index] ?? "" }],
  );
}

// Each pattern starts only where a run of its characters does, or reads a bounded
// scheme, so a long text with no address in it is still read in one pass.
/** An address with its scheme, up to a space, a quote or an angle bracket. */
const SCHEMED = /(?<![\p{L}\p{N}])[a-z][a-z0-9+.-]{0,30}:\/\/[^\s<>"]+/giu;
/** A website's name with no scheme, as a mail program makes a link of it: example.com/page. */
const NAMED_SITE =
  /(?<![\p{L}\p{N}@/._-])(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?![\p{L}\p{N}@-])(?::\d+)?(?:[/?#][^\s<>"]*)?/gu;
const MAILBOX = /(?<![\w.!#$%&'*+=?^{|}~-])[\w.!#$%&'*+=?^{|}~-]+@[\p{L}\p{N}.-]+/gu;

/** The web addresses a text holds, each without the punctuation that ends its sentence. */
function webAddresses(text: string): string[] {
  return [...text.matchAll(SCHEMED), ...text.matchAll(NAMED_SITE)].map(
    ([address]) => endings(address).at(-1) ?? address,
  );
}

const ENDS_A_SENTENCE = /[.,;:!?'")\]}>。，、；：！？）」』”’]$/u;
/** Words written without spaces can follow an address at once: 见example.com吧. */
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u;

/** No sentence closes an address with more marks than this; a longer run is not read further. */
const MOST_ENDINGS = 16;

/**
 * Where an address found in running text may end, longest first: a mail
 * program leaves out the punctuation after it, and programs differ on how
 * much, so each shorter reading is the same address.
 */
function endings(found: string): string[] {
  const all = [found];
  const unspaced = found.search(UNSPACED);
  let text = unspaced > 0 ? found.slice(0, unspaced) : found;
  if (text !== found) all.push(text);
  while (ENDS_A_SENTENCE.test(text) && all.length < MOST_ENDINGS) {
    text = text.slice(0, -1);
    all.push(text);
  }
  return all;
}

/** An address in one spelling: its host lowered, its odd characters escaped, with no slash at its end. */
function canonical(address: string): string {
  try {
    return new URL(address).href.replace(/\/$/, "");
  } catch {
    return address;
  }
}

/** Every address the approved text holds, as a link in the HTML part may spell it. */
function addressesHeld(text: string): Set<string> {
  const held = new Set<string>();
  for (const [found] of text.matchAll(SCHEMED))
    for (const address of endings(found)) held.add(canonical(address));
  // A name with no scheme is linked with either.
  for (const [found] of text.matchAll(NAMED_SITE))
    for (const address of endings(found))
      for (const scheme of ["http", "https"]) held.add(canonical(`${scheme}://${address}`));
  for (const [found] of text.matchAll(MAILBOX))
    for (const address of endings(found.replace(/^\W+/, "")))
      held.add(canonical(`mailto:${address.toLowerCase()}`));
  return held;
}

function isHeld(address: string, held: ReadonlySet<string>): boolean {
  if (/^mailto:/i.test(address)) return held.has(canonical(address.toLowerCase()));
  return held.has(canonical(/^[a-z][a-z0-9+.-]*:/i.test(address) ? address : `http://${address}`));
}

/** How many changes a refusal or an answer names, and how much of each. */
const MOST_NAMED = 5;
const LONGEST_NAMED = 200;

const cut = (text: string) =>
  text.length > LONGEST_NAMED ? `${text.slice(0, LONGEST_NAMED)}…` : text;

/** One change in words the app may say as its own: they quote only what was approved. */
function approvedWords(change: DraftChange): string {
  // i18n-exempt: words served to the crew, which stay English
  switch (change.where) {
    case "to":
    case "cc":
    case "bcc":
      return "its recipients";
    case "subject":
      return "its subject";
    case "spacing":
      return "its line breaks";
    case "link":
      return "a link in its formatted text";
    default:
      return change.approved ? `"${cut(change.approved)}"` : "its text";
  }
}

/**
 * What changed, in two parts: `own` names the approved words, or the part of
 * the email, that Gmail changed, and `stored` quotes what the draft holds in
 * their place, which are Google's words.
 */
export function changeWords(changes: readonly DraftChange[]): { own: string; stored: string } {
  const list = (named: readonly string[]) => {
    const each = [...new Set(named.filter(Boolean))];
    const more = each.length - MOST_NAMED;
    // i18n-exempt: words served to the crew, which stay English
    return [...each.slice(0, MOST_NAMED), ...(more > 0 ? [`${more} more`] : [])];
  };
  const all = list(changes.map(approvedWords));
  // i18n-exempt: words served to the crew, which stay English
  const own = all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : (all[0] ?? "");
  return {
    own,
    stored: list(changes.map((change) => cut(change.stored))).join(", "),
  };
}

/** The changes as an answer lists them, the longest passages cut. */
export function namedChanges(changes: readonly DraftChange[]) {
  return changes.slice(0, MOST_NAMED).map((change) => ({
    where: change.where,
    approved: cut(change.approved),
    gmail_holds: cut(change.stored),
  }));
}

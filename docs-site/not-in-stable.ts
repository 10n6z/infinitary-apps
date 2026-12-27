// The line under a page's title naming what it describes that no stable
// release holds yet (docs/docs-site.md, "The line on a change no stable
// holds"). scripts/docs-site-whats-new.ts writes the changes when the site is
// built, src/components/PageTitle.astro draws the line, and the site's check
// compares each built page with it.
import type { SiteWord } from "./languages.ts";

/** A change's title, English as its release note is, and the first alpha that holds it, null while no release does. */
export type PendingChange = { title: string; alpha: string | null };

/** The changes no stable holds, by the English page's file name; a page with none is not listed. */
export type NotInStable = Record<string, PendingChange[]>;

/** Where every line leads, in each language's own pages. */
export const CHANNELS_PAGE = "update-and-remove/#stable-or-alpha";

export type LinePart = { kind: "text" | "title" | "version" | "link"; text: string };

type Slot = LinePart | LinePart[];

/** A sentence with each {slot} filled; a sentence that leaves a slot out would hide a fact, so it is refused. */
function filled(template: string, slots: Record<string, Slot>): LinePart[] {
  for (const name of Object.keys(slots))
    if (!template.includes(`{${name}}`)) throw new Error(`"${template}" has no {${name}}`);
  return template.split(/(\{\w+\})/).flatMap((piece): Slot => {
    const slot = /^\{(\w+)\}$/.exec(piece)?.[1];
    if (slot === undefined) return piece === "" ? [] : { kind: "text", text: piece };
    const value = slots[slot];
    if (value === undefined) throw new Error(`"${template}" names {${slot}}, which the line does not have`);
    return value;
  });
}

/** The line in one language, in parts, so the title and version can keep their own language and direction. */
export function notInStableLine(
  words: Partial<Record<SiteWord, string>>,
  changes: PendingChange[],
): LinePart[] {
  const word = (key: SiteWord) => {
    const value = words[key];
    if (!value) throw new Error(`The site's words lack "${key}"`);
    return value;
  };
  const named = changes.flatMap(({ title, alpha }, index) => {
    const change: LinePart = { kind: "title", text: title };
    const item =
      alpha === null
        ? filled(word("notInStable.unreleased"), { change })
        : filled(word("notInStable.alpha"), { change, version: { kind: "version", text: alpha } });
    return index === 0 ? item : [{ kind: "text" as const, text: word("notInStable.separator") }, ...item];
  });
  return filled(word("notInStable.line"), {
    changes: named,
    link: { kind: "link", text: word("notInStable.link") },
  });
}

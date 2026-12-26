import { savedTaskTitle } from "@shared/taskTitle";

/** What the first mate's work tools ask the host for the words a call left out. */
export type NamedWords = {
  /** The captain's messages the running call named with `ask_id`, or undefined when it named none. */
  namedWords?(): NamedMessages | undefined;
};

/** The named messages' words, and whether one of them came before the running turn. */
export type NamedMessages = { words?: string; earlier: boolean };

/** The fields that make a call a step of other work or another try at it. */
type StepFields = {
  user_words?: string | undefined;
  parent?: string | undefined;
  blocked_by?: readonly string[] | undefined;
  basis?: string | undefined;
  internal_step?: boolean | undefined;
  review_of?: string | undefined;
  escalate_from?: string | undefined;
};

/**
 * The captain's words a hand-over carries, and what its answer says of them.
 * A call that wrote none carries the messages it named that the running turn
 * holds. An earlier message names what the work answers, never who asked for
 * it now, so work begun from a report never borrows its words. A step, a
 * review or a retry takes none here, since each keeps its own rule: a step
 * the captain gave no words for says so in its brief, a review reads its
 * builder's words, and a retry keeps the words it was first asked with.
 * Empty `user_words` say the captain gave none.
 */
export function carriedWords(
  call: StepFields,
  host: NamedWords,
): { words: string | undefined; note: string } {
  if (call.user_words !== undefined) return { words: call.user_words, note: "" };
  const none = { words: undefined, note: "" };
  if (call.internal_step || call.review_of?.trim() || call.escalate_from?.trim()) return none;
  const named = host.namedWords?.();
  if (!named) return none;
  if (call.parent?.trim() || call.blocked_by?.length || call.basis?.trim())
    return { words: undefined, note: STEP_NOT_COPIED_NOTE };
  return {
    words: named.words,
    note: `${named.words ? FILLED_WORDS_NOTE : ""}${named.earlier ? EARLIER_NOT_COPIED_NOTE : ""}`,
  };
}

/** A new task's title as the first mate wrote it, cut after a whole word when it is too long. */
export function handOverTitle(title: string): string {
  return savedTaskTitle(title.trim());
}

// i18n-exempt: a tool answer served to the first mate, never shown to a person
const FILLED_WORDS_NOTE = " It carries the captain's whole message as their words.";
// i18n-exempt: a tool answer served to the first mate, never shown to a person
const STEP_NOT_COPIED_NOTE =
  " The message ask_id names was not copied, as this work has a parent, blocked_by or basis: its brief says the captain gave no words for it.";
// i18n-exempt: a tool answer served to the first mate, never shown to a person
const EARLIER_NOT_COPIED_NOTE =
  " A message ask_id names from an earlier turn was not copied as the captain's words.";

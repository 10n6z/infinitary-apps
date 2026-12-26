import { savedTaskTitle } from "@shared/taskTitle";

/** What the first mate's work tools ask the host for the words a call left out. */
export type NamedWords = {
  /** The text of every captain's message the running call named with `ask_id`, whole and in order. */
  namedWords?(): string | undefined;
};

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
 * The captain's words a hand-over carries when its call wrote none: the
 * messages it named, as they were sent. A step, a review or a retry takes
 * none here, since each keeps its own rule: a step the captain gave no words
 * for says so in its brief, a review reads its builder's words, and a retry
 * keeps the words it was first asked with. Empty `user_words` say the
 * captain gave none.
 */
export function filledWords(call: StepFields, host: NamedWords): string | undefined {
  if (call.user_words !== undefined) return undefined;
  const step =
    call.parent?.trim() ||
    call.blocked_by?.length ||
    call.basis?.trim() ||
    call.internal_step ||
    call.review_of?.trim() ||
    call.escalate_from?.trim();
  return step ? undefined : host.namedWords?.();
}

/** A new task's title as the first mate wrote it, cut after a whole word when it is too long. */
export function handOverTitle(title: string): string {
  return savedTaskTitle(title.trim());
}

// i18n-exempt: a tool answer served to the first mate, never shown to a person
export const FILLED_WORDS_NOTE = " It carries the captain's whole message as their words.";

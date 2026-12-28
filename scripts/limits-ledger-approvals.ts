import type { LimitEntry } from "./limits.ts";
import { physical } from "./limits-ledger.ts";

/** The part of LIMITS for approval cards and the answers their presses send back. */
export const APPROVAL_LIMITS: Record<string, Record<string, LimitEntry>> = {
  "src/core/orchestrator/sharedAnswers.ts": {
    FILED_ANSWERS_MAX: physical("each past it is saved whole; the message names its file"),
    UNFILED_ANSWERS_MAX: physical("each past it is left out; the message names the read for it"),
  },
  "src/shared/writeAsk.ts": {
    APPROVAL_ROW_LIMIT: physical("the next ask starts another card; a click carries 256 answers"),
    WRITE_ASK_CAP: physical(
      "answered asks drop first; a waiting one that drops is refused at once; ask again",
    ),
  },
};

import type { Scenario } from "../mockProvider";

/** The words in a crewmate's brief that make it run a command which does not end by itself. */
export const HELD_COMMAND_PROBE = "held command probe";
/** The file that command leaves in the working copy once it runs. */
export const HELD_COMMAND_STARTED = "held-command-started";

/** Outside request #922: a crewmate whose command macOS holds is still in its turn. */
export const heldCommand: Scenario =
  () =>
  ({ body, isFirstmate, wantsStream, hasToolResults }) => {
    if (isFirstmate || !wantsStream || hasToolResults || !body.includes(HELD_COMMAND_PROBE))
      return undefined;
    return {
      calls: [
        { name: "bash", args: { command: `: > ${HELD_COMMAND_STARTED}; exec /bin/sleep 600` } },
      ],
    };
  };

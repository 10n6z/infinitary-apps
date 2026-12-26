import { runGitProcess } from "./gitProcess";

/**
 * How the app's own git steps skip the hooks a person has: a commit, a push
 * or a new working copy of the app's must not stall or fail on them, while a
 * crewmate's git obeys them (docs/forge.md, "Hooks").
 *
 * `core.hooksPath` turns off hook files on every git, and nothing else. Git
 * 2.54 brought in hooks set in the configuration, `hook.<name>.event`, which
 * it does not reach. From 2.55 `hook.<event>.enabled=false` turns off every
 * hook of an event. Git 2.54 itself reads that key as a hook called
 * `<event>`, so there each configured hook is turned off by its own name.
 * An older git ignores both.
 */

/**
 * Every event git runs hooks for, as githooks(5) lists them: the same in
 * 2.54.0, 2.55.0 and 2.56.1. An event a later git adds belongs here.
 */
export const GIT_HOOK_EVENTS = [
  "applypatch-msg",
  "pre-applypatch",
  "post-applypatch",
  "pre-commit",
  "pre-merge-commit",
  "prepare-commit-msg",
  "commit-msg",
  "post-commit",
  "pre-rebase",
  "post-checkout",
  "post-merge",
  "pre-push",
  "pre-receive",
  "update",
  "proc-receive",
  "post-receive",
  "post-update",
  "reference-transaction",
  "push-to-checkout",
  "pre-auto-gc",
  "post-rewrite",
  "sendemail-validate",
  "fsmonitor-watchman",
  "p4-changelist",
  "p4-prepare-changelist",
  "p4-post-changelist",
  "p4-pre-submit",
  "post-index-change",
] as const;

/** The `GIT_CONFIG_PARAMETERS` entries that turn hooks off without reading what is configured. */
export const HOOKS_OFF: readonly string[] = [
  "'core.hooksPath=/dev/null'",
  ...GIT_HOOK_EVENTS.map((event) => `'hook.${event}.enabled=false'`),
];

/**
 * The entry that turns one configured hook off. The key is quoted apart from
 * its value, since a name may hold an `=`, which would end the key in the
 * one-piece form.
 */
function namedHookOff(name: string): string {
  return `'hook.${name.replace(/'/g, "'\\''")}.enabled'='false'`;
}

/**
 * How long an answer about the search path's git stands: the computer's
 * package manager can put another version there while the app runs.
 */
const VERSION_STANDS_MS = 10 * 60 * 1000;

type VersionRead = { at: number; byName: boolean | undefined; reading: Promise<boolean> };
const versions = new Map<string, VersionRead>();

/**
 * Whether the git on the search path `path` needs its hooks turned off by
 * name: known at once after the first read, so a later start waits for nothing.
 */
export function hooksGoByName(
  path: string,
  env: () => NodeJS.ProcessEnv,
): boolean | Promise<boolean> {
  const known = versions.get(path);
  if (known && Date.now() - known.at < VERSION_STANDS_MS) return known.byName ?? known.reading;
  const reading = runGitProcess("git", ["--version"], { env: env(), maxBuffer: 64 * 1024 }).then(
    (said) => /^git version 2\.54\b/.test(said),
    // The command this read is for then meets the same failure, and says it.
    () => false,
  );
  const read: VersionRead = { at: Date.now(), byName: undefined, reading };
  versions.set(path, read);
  void reading.then((byName) => {
    read.byName = byName;
  });
  return reading;
}

/** The entries that turn off, by name, each hook the configuration read from `repoDir` sets. */
export async function namedHooksOff(
  repoDir: string,
  options: { env: NodeJS.ProcessEnv; signal?: AbortSignal },
): Promise<string[]> {
  const listed = await runGitProcess(
    "git",
    ["-C", repoDir, "config", "--null", "--name-only", "--get-regexp", "^hook\\..*\\.event$"],
    { ...options, maxBuffer: 1024 * 1024 },
    // Git ends 1 when none is set, and says what else is wrong again in the command itself.
  ).catch(() => "");
  const names = listed
    .split("\0")
    .filter(Boolean)
    .map((key) => key.slice("hook.".length, -".event".length));
  return [...new Set(names)].map(namedHookOff);
}

import { readFile, readlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { shellWord } from "../devices/shellWord";
import type { BuildDownload } from "./releaseBuilds";

/**
 * The person's Nix profile that holds the running copy. A profile is managed
 * by `nix-env` or by `nix profile`, never both: `nix-env` refuses one that
 * `nix profile` wrote, and `nix profile` converts one that `nix-env` wrote.
 */
export type NixProfile = { path: string } & (
  | { tool: "nix-env" }
  | { tool: "nix-profile"; storePath: string; priority: number }
);

/** What `nix profile` gives an element unless told otherwise. */
const DEFAULT_PRIORITY = 5;

const manifestSchema = z.object({
  // A list up to manifest version 2, and keyed by name from version 3.
  elements: z.preprocess(
    (elements) => (elements && typeof elements === "object" ? Object.values(elements) : elements),
    z.array(
      z.object({
        active: z.boolean().default(true),
        priority: z.number().default(DEFAULT_PRIORITY),
        storePaths: z.array(z.string()),
      }),
    ),
  ),
});

function elementsOf(manifest: string) {
  try {
    return manifestSchema.parse(JSON.parse(manifest)).elements;
  } catch {
    return [];
  }
}

const textAt = (path: string): Promise<string | null> => readFile(path, "utf8").catch(() => null);

/**
 * The person's profile whose own manifest lists the store path this copy runs
 * from; null when none does, as for a copy the system's configuration or Home
 * Manager installs.
 */
export async function readNixProfile(
  resourcesDir: string,
  env: NodeJS.ProcessEnv,
): Promise<NixProfile | null> {
  const storePath = /^\/nix\/store\/[^/]+/.exec(resourcesDir)?.[0];
  if (!storePath) return null;
  const home = env.HOME || homedir();
  const links = [
    join(home, ".nix-profile"),
    // Where Nix keeps it with `use-xdg-base-directories`.
    join(env.XDG_STATE_HOME || join(home, ".local/state"), "nix/profile"),
  ];
  for (const link of links) {
    // One link only, as Nix reads it: the profile it names is itself a link
    // to a generation, which an update replaces.
    const target = await readlink(link).catch(() => null);
    if (target === null) continue;
    const path = resolve(dirname(link), target);
    const manifest = await textAt(join(path, "manifest.json"));
    if (manifest !== null) {
      const element = elementsOf(manifest).find(
        ({ active, storePaths }) => active && storePaths.includes(storePath),
      );
      if (element) return { path, tool: "nix-profile", storePath, priority: element.priority };
    } else if ((await textAt(join(path, "manifest.nix")))?.includes(`"${storePath}"`)) {
      return { path, tool: "nix-env" };
    }
  }
  return null;
}

/**
 * The command that puts an offered Nix build in place of the installed one,
 * in the profile that holds it; none for a copy no profile of the person's
 * holds, where any would install a second copy. An absent profile is another
 * computer's, which this one cannot read.
 *
 * `nix profile` never replaces a package: two that share a file conflict
 * unless their priorities differ. So the new one goes in beside the old at
 * another priority and the old one leaves only once that worked, which keeps
 * a copy installed when the build fails. `install` is the spelling every Nix
 * knows; `add` came with 2.30.
 */
export function nixUpdateCommand(
  profile: NixProfile | null | undefined,
  download: BuildDownload,
): string | null {
  if (profile === null) return null;
  // i18n-exempt: a shell command a person runs, the same in every language
  const build = `(import <nixpkgs> {}).callPackage (builtins.fetchurl { url = "${download.url}"; sha256 = "${download.sha256}"; }) {}`;
  // The query stops the line where nix-env manages no Infinitary, before it
  // installs a second copy.
  // i18n-exempt: a shell command a person runs, the same in every language
  if (!profile) return `nix-env -q 'infinitary.*' && nix-env -iE '_: ${build}'`;
  const at = shellWord(profile.path);
  // i18n-exempt: a shell command a person runs, the same in every language
  if (profile.tool === "nix-env") return `nix-env -p ${at} -iE '_: ${build}'`;
  // i18n-exempt: a shell command a person runs, the same in every language
  const nix = "nix --extra-experimental-features 'nix-command flakes' profile";
  const priority = profile.priority === DEFAULT_PRIORITY ? DEFAULT_PRIORITY - 1 : DEFAULT_PRIORITY;
  // i18n-exempt: a shell command a person runs, the same in every language
  return `${nix} install --profile ${at} --priority ${priority} --impure --expr '${build}' && ${nix} remove --profile ${at} ${shellWord(profile.storePath)}`;
}

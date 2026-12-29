import { existsSync, readdirSync, readFileSync, rmdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { writePrivate } from "../devices/identity";
import { JoinedHome } from "../devices/joinedHome";
import { bringKeptFiles, KEPT_FILES_DIR } from "../tasks/keptFilesFolder";
import { ARRIVED_FILE, ARRIVING_FILE, arriveUnderWay, HOME_ARRIVING_DIR } from "./arriving";
import { HandOverJournal, handOverStepSchema, undoHandOver } from "./handOverJournal";
import { JOINING_FILE } from "./joinHere";
import { leftRecordFor } from "./leavingSignIns";
import { pendingNeeds } from "./pendingMove";
import { firstMateLivesIn, HOME_MOVING, MOVED_AWAY_DIR } from "./record";

/**
 * The computer a first mate leaves keeps the working files the person chose
 * to keep there (docs/task-retention.md, "Keeping working files longer"):
 * once the first mate moved away or stepped down, its own Kept working files
 * folder in the main data folder, which a move never carries
 * (`RECORD_ROOTS`), and any an earlier version's hand-over set aside under
 * `moved-away/<move>/work/`, come into the work folder's, the one
 * `KeptFilesStore` lists there. The home then lists them in Settings, ends
 * them at the chosen time and removes them with Remove and Purge task data,
 * as any kept on a computer that runs work (`KeptFilesElsewhere`).
 *
 * It is `bringKeptAside` the other way, beside `takeSignInsLeftHere`: taken
 * at the work run's start under its folder's lock, before `KeptFilesStore`
 * opens, only for the home this work runs for, and only once no move or
 * join can still put a first mate's record back here. A failed step takes
 * the whole of it back from its journal, so the next start tries again.
 */

/** The work folder's journal of a bring not settled yet, every step noted before it is made. */
export const KEPT_FILES_LEFT_FILE = "taking-kept-files.json";

/** Where the spent indexes and what an undo found made again go, under the move's own folder of `moved-away/`. */
export const KEPT_LEFT_HERE_DIR = "kept-files-left";

const journalSchema = z.object({ steps: z.array(handOverStepSchema) });

export type KeptFilesLeftTaken =
  /** Nothing to bring: a first mate lives here or may return, none left, or the work runs for another home. */
  | { kind: "none" }
  /** `folders` task folders came, from the main folder and from the earlier hand-overs `from` names. */
  | { kind: "taken"; folders: number; from: string[] }
  /** A bring failed and was taken back; the files stay where they were. */
  | { kind: "undone"; error: string }
  /** A step of an earlier bring could not be taken back yet; nothing else is tried until it is. */
  | { kind: "held" };

export type TakeKeptFilesOptions = {
  /** The work folder; the main data folder is the one it sits in. */
  workDir: string;
  /** The key of the home the work runs for (`DeviceGrant.homeKey`). */
  homeKey: string;
  log: (line: string) => void;
  /** Lets a test stop the bring at any step. */
  beforeStep?: ConstructorParameters<typeof HandOverJournal>[3];
};

function names(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

const holdsAny = (dir: string) => names(dir).length > 0;

/**
 * Whether a first mate's record may still come back to this computer and
 * look for its files where they are: a move whose destination has not
 * answered, a join still under way, or an arrive not finished.
 */
function mayStillReturn(homeData: string, workDir: string, move: string): boolean {
  if (pendingNeeds(join(homeData, HOME_MOVING), move)) return true;
  const arriving = join(workDir, HOME_ARRIVING_DIR, move);
  return existsSync(join(arriving, ARRIVING_FILE)) && !existsSync(join(arriving, ARRIVED_FILE));
}

/** Whether a join's journal stands in the main folder, or one that cannot be read, which may name any move. */
function joinUnderWay(homeData: string): boolean {
  try {
    readFileSync(join(homeData, JOINING_FILE));
    return true;
  } catch (caught) {
    return (caught as NodeJS.ErrnoException).code !== "ENOENT";
  }
}

/**
 * The earlier hand-overs under `moved-away/` whose set-aside work folder
 * still holds kept files and served the home `homeKey`, as its own
 * `home.json` says; one served another home stays for its own removal.
 */
function setAsideFor(
  homeData: string,
  workDir: string,
  homeKey: string,
  /** Also those a first mate's record may still come back for. */
  returning = false,
): string[] {
  return names(join(homeData, MOVED_AWAY_DIR)).filter((move) => {
    const work = join(homeData, MOVED_AWAY_DIR, move, "work");
    if (!holdsAny(join(work, KEPT_FILES_DIR))) return false;
    if (!returning && mayStillReturn(homeData, workDir, move)) return false;
    return new JoinedHome(work, () => {}).read()?.grant.homeKey === homeKey;
  });
}

/**
 * Whether the work half of the computer a first mate left may still need
 * `move`'s set-aside folder: a bring not settled yet, whose undo puts files
 * back there; kept files of this home that hand-over set aside and that have
 * not come yet; or `move`'s record is the one that says whose the kept files
 * left in the main folder are, and they have not come yet.
 */
export function keptFilesNeed(workDir: string, move: string, homeKey: string | null): boolean {
  if (existsSync(join(workDir, KEPT_FILES_LEFT_FILE))) return true;
  const homeData = dirname(workDir);
  if (homeKey === null || firstMateLivesIn(homeData)) return false;
  if (setAsideFor(homeData, workDir, homeKey, true).includes(move)) return true;
  return holdsAny(join(homeData, KEPT_FILES_DIR)) && leftRecordFor(homeData, homeKey) === move;
}

function readSteps(file: string): z.infer<typeof handOverStepSchema>[] {
  return journalSchema.parse(JSON.parse(readFileSync(file, "utf8"))).steps;
}

/** Deletes `dir`, then each folder above it up to `top`, while each is empty. */
function dropEmptied(dir: string, top: string): void {
  for (let at = dir; ; at = dirname(at)) {
    try {
      rmdirSync(at);
    } catch {
      return;
    }
    if (at === top) return;
  }
}

/**
 * Brings the kept files a first mate left on this computer into the work
 * folder's Kept working files folder. Takes back first what an earlier bring
 * cut short left. Answers what happened; never throws for a bring, and never
 * reads a kept file: only the folders' indexes and entries.
 */
export function takeKeptFilesLeftHere(options: TakeKeptFilesOptions): KeptFilesLeftTaken {
  const { workDir, homeKey, log } = options;
  const homeData = dirname(workDir);
  const file = join(workDir, KEPT_FILES_LEFT_FILE);
  const save = (steps: readonly z.infer<typeof handOverStepSchema>[]) =>
    writePrivate(file, `${JSON.stringify({ steps })}\n`);
  if (existsSync(file)) {
    let steps: z.infer<typeof handOverStepSchema>[];
    try {
      steps = readSteps(file);
    } catch (error) {
      // i18n-exempt: a line of the work log, never shown
      log(`the journal of an earlier kept files bring does not read; it stays: ${String(error)}`);
      return { kind: "held" };
    }
    const left = undoHandOver(steps, join(workDir, "kept-files-made-since"), log);
    if (left.length) {
      save(left);
      return { kind: "held" };
    }
    rmSync(file, { force: true });
  }
  // A first mate lives here, or is arriving or joining: the kept files here are its own.
  if (firstMateLivesIn(homeData) || arriveUnderWay(workDir) || joinUnderWay(homeData))
    return { kind: "none" };
  const main = join(homeData, KEPT_FILES_DIR);
  const move = leftRecordFor(homeData, homeKey);
  const fromMain = move !== null && holdsAny(main) && !mayStillReturn(homeData, workDir, move);
  const earlier = setAsideFor(homeData, workDir, homeKey);
  if (!fromMain && earlier.length === 0) return { kind: "none" };
  const spentIn = (at: string) => join(homeData, MOVED_AWAY_DIR, at, KEPT_LEFT_HERE_DIR);
  // The undo's own place: the move whose record says these files are this home's, or the first earlier hand-over.
  const aside = spentIn(fromMain && move ? move : (earlier[0] as string));
  const journal = new HandOverJournal([], save, join(aside, "made-since"), options.beforeStep);
  const to = join(workDir, KEPT_FILES_DIR);
  const sources = [
    ...(fromMain && move ? [{ from: main, spent: join(spentIn(move), "main") }] : []),
    ...earlier.map((at) => ({
      from: join(homeData, MOVED_AWAY_DIR, at, "work", KEPT_FILES_DIR),
      spent: join(spentIn(at), "work"),
    })),
  ];
  let folders = 0;
  try {
    for (const { from, spent } of sources) folders += bringKeptFiles(from, to, spent, journal);
  } catch (error) {
    // i18n-exempt: a line of the work log, never shown
    log(`could not bring the kept files a first mate left; taking it back: ${String(error)}`);
    const left = undoHandOver(journal.steps, join(aside, "made-since"), log);
    if (left.length) {
      save(left);
      return { kind: "held" };
    }
    rmSync(file, { force: true });
    return { kind: "undone", error: String(error) };
  }
  rmSync(file, { force: true });
  // The spent indexes listed only what came, and an emptied folder would list nothing.
  for (const { from, spent } of sources) {
    rmSync(spent, { recursive: true, force: true });
    dropEmptied(dirname(spent), dirname(dirname(spent)));
    dropEmptied(from, from === main ? from : dirname(dirname(from)));
  }
  // i18n-exempt: a line of the work log, never shown
  log(`brought ${folders} kept folder(s) a first mate left here`);
  return { kind: "taken", folders, from: earlier };
}

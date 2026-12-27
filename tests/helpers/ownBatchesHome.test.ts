import { expect, it, vi } from "vitest";
import { EXPORT, home, PARSER, REPO } from "./ownBatchesHome";
import { scratchDir } from "./scratchDirs";

/**
 * Intent: INF-20151's goal, "Tests built on the shared batch home start no real git program unless
 * they ask for one": in a case of 49 homes the starts alone took most of its 5 seconds on hosted
 * Linux, and two cases ran out of them.
 */

const programs = vi.hoisted(() => [] as string[][]);
vi.mock("node:child_process", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:child_process")>()),
  spawn: (file: string, args: string[]) => {
    programs.push([file, ...args]);
    throw new Error("This test starts no program.");
  },
}));

/** A batch forms from the waiting batch's tip, and the tip then tries a change waiting behind it. */
async function formsAndTries(options?: Parameters<typeof home>[1]) {
  programs.length = 0;
  const at = home(undefined, options);
  at.approve(PARSER);
  await at.pass();
  expect(at.members()).toEqual([PARSER.id]);
  at.approve(EXPORT);
  await at.pass();
  // A try that git failed ends with that failure.
  await Promise.allSettled([at.batches().fitted(REPO)]);
  expect(at.record().line.map((change) => change.taskId)).toEqual([EXPORT.id]);
  return programs;
}

it("starts no program for a home whose test names no folder", async () => {
  expect(await formsAndTries()).toEqual([]);
});

it("starts git in the folder a test names", async () => {
  const path = scratchDir("infinitary-own-batches-home-");
  const started = await formsAndTries({ path });
  expect(started.filter((args) => args.includes("git") && args.includes(path))).not.toEqual([]);
});

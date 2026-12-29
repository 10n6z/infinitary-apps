import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { scratchDir } from "./scratchDirs";

/** What the driver holds at one reading (tests/helpers/graphicsDriver.c). */
export type DriverReading = {
  chip?: Record<string, unknown>;
  connections?: Record<string, unknown>[];
  changes?: number;
  fault?: "ends" | "hangs";
};

let built: string | undefined;

/** The app's own graphics program over these entries, in the order it reads them; its path. */
export function graphicsProgramOver(readings: readonly DriverReading[]): string {
  const root = resolve(import.meta.dirname, "../..");
  if (!built) {
    const program = join(scratchDir("infinitary-graphics-driver-"), "built");
    execFileSync("/usr/bin/xcrun", [
      ...["clang", "-O2", "-framework", "CoreFoundation", "-o", program],
      join(root, "scripts/graphics-use.c"),
      join(root, "tests/helpers/graphicsDriver.c"),
    ]);
    built = program;
  }
  const own = join(scratchDir("infinitary-graphics-driver-"), "program");
  copyFileSync(built, own);
  execFileSync("/usr/bin/plutil", ["-convert", "xml1", "-o", `${own}.plist`, "-"], {
    input: JSON.stringify(readings.map((reading) => ({ connections: [], ...reading }))),
  });
  return own;
}

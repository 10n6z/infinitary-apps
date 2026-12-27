# A start that goes no further

From taking the work folder's lock to starting the crew job,
a work run's start is one stretch on the main thread.
A system call that never answers there stops every timer in the run,
and the guard beside it (`docs/run.md`, "When the system pauses it") starts only after that stretch,
so nothing else could say where the run is held.

- **Each step names itself first.**
  Each writes its name to the work folder's `work.log` before it runs,
  as `[start] <step>` with the time since the lock,
  up to `dialing-home` (`startSteps`, `src/core/helper/startSteps.ts`).
  In the log of a run that is still going but silent,
  the last line is the step that holds it.
- **An error that ends a run is in the log too.**
  `work.log` gets it as well as stderr (`src/main/work.ts`),
  since Task Scheduler keeps nothing a run writes.
- **On Windows, a failed installer check keeps the stacks.**
  `docs/windows.md`, "A program that stopped answering", says where and how to read them.

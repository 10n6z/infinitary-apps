# When slowing the crew fails on Linux

Task programs on Linux share one memory ceiling, and at 90% of it the kernel slows them all rather than stopping one (`docs/helper.md`, "Task programs in groups of their own").
Past that point (`MemoryHigh`) it only ever slows.
A crew whose own memory is past it with its swap full would stay slowed for as long as its programs live,
every task's program code dropped and read again.

- **How the app sees it.**
  The watch that reads every task's group each five seconds judges it (`easeCrew`, `src/core/placed/crewMemory.ts`).
  Slowing has failed after 30 seconds held, every program of the crew stalled at once for at least a tenth of them (`full` in `memory.pressure`),
  with own memory (`anon` and `shmem` in `memory.stat`) above 80% of the ceiling.
  So neither a short peak nor file cache counts.
- **What it does.**
  It sets `MemoryMax` on the one task slice that holds the most, then moves the crew's `MemoryHigh` up to the ceiling (`liftCrew`, `src/core/crewGroups.ts`).
  The other tasks get half of the ceiling's last tenth to run in.
  That task gets what is left, which can be less than it holds already.
  The kernel frees what it can there and stops a program only of that task, whose crewmate hears it as any other stop.
  Where a lifted crew is still stalled at its ceiling, the task that then holds the most gives up as much again 30 seconds later.
- **When it ends.**
  Once the crew's own memory is at 80% of the ceiling or less, `MemoryHigh` goes back to 90%, and the next look takes the task's limit off.
  A limit that an app that quit meanwhile left goes the same way.
- **What it covers.**
  Every program in the crew slice, whether or not it asked the heavy-run line, a program that fills in-memory files included.
- **What it cannot do.**
  The kernel picks what to stop by the memory a process maps, and no process maps files in memory.
  So the task of a program that fills them can lose its model client before that program.
  Files left in a folder every program shares, such as `/dev/shm`, stay after a stop, and then only the other tasks' room is won back.

`src/core/placed/crewMemory.test.ts` replays a real kernel's readings through the watch, and `src/core/crewGroups.test.ts` holds the order the limits are set in.

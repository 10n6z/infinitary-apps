# When slowing the crew fails on Linux

Task programs on Linux share one memory ceiling, and at 90% of it the kernel slows them all rather than stopping one (`docs/helper.md`, "Task programs in groups of their own").
Past that point (`MemoryHigh`) it only ever slows.
A crew whose own memory is past it with its swap full would stay slowed for as long as its programs live,
every task's program code dropped and read again.

- **How the app sees it.**
  The watch that reads every task's group each five seconds judges it (`easeCrew`, `src/core/placed/crewMemory.ts`).
  Slowing has failed after 30 seconds held with own memory (`anon` and `shmem` in `memory.stat`) above 80% of the ceiling and either of two signs.
  One is every program of the crew stalled at once for at least a tenth of that time (`full` in `memory.pressure`).
  The other is less than 5% of the ceiling in droppable files and kernel caches at every look, with at most a fifth of swap free.
  After a lift, pages coming back from swap can leave programs competing for the last few pages at the ceiling.
  Then less than 5% of the ceiling free also counts in place of tight swap.
  Each sees what the other misses.
  The stall reads near zero while a busy program runs beside the stuck ones, and swap says nothing where a container's limit keeps programs from it.
  So neither a short peak that still pages out nor file cache counts.
- **What it does.**
  It sets `MemoryMax` on the one task slice that holds the most, then moves the crew's `MemoryHigh` up to the ceiling (`liftCrew`, `src/core/crewGroups.ts`).
  The other tasks get half of the ceiling's last tenth to run in.
  That task gets what is left, which can be less than it holds already.
  The kernel then pages that task out, and stops a program of its own if it still needs more; its crewmate hears that as any other stop.
  Where slowing fails at the ceiling too, the task that then holds the most gives up as much again 30 seconds later.
- **When it ends.**
  Once the crew's own memory is at 80% of the ceiling or less, `MemoryHigh` goes back to 90% and the task's limit comes off.
  A limit that an app that quit meanwhile left goes the same way.
  Whether the crew is lifted is read from its own `memory.high` each time, since systemd can still apply a change whose command ran past its time limit.
- **What it covers.**
  Every program in the crew slice, whether or not it asked the heavy-run line, a program that fills in-memory files included.
- **What it cannot do.**
  Two limits hold a lifted crew: the one task's own, inside which the kernel stops only that task's programs, and the ceiling every task shares.
  Where the other tasks grow past what is left under the ceiling, the kernel chooses across all of them.
  It chooses by the memory a process maps, and a program can fill files in memory without mapping them.
  So the task of a program that fills them can lose its model client before that program.
  Files left in a folder every program shares, such as `/dev/shm`, stay after a stop, and then only the other tasks' room is won back.
  A task that writes or reads many files can also slow the others for seconds at a time,
  since the kernel pages out their idle memory to keep files;
  it can still free those files,
  so that is not a slowing that failed.
- **Without pressure accounting.**
  A Linux kernel can run with it off (`psi=0`, or built without it), and then has no `memory.pressure`.
  The swap sign works there too, a computer with no swap included.
  Left out is a container there whose own limit keeps its programs from the computer's swap, because nothing the app reads tells that swap from free room.
  A crewmate there does not hear that its programs are slowed, only that one was stopped.

`src/core/placed/crewMemory.test.ts` replays a real kernel's readings through the watch, and `src/core/crewGroups.test.ts` holds the order the limits are set in.

# A page start's Windows test

`src/core/browser/pageStarts.windows.integration.test.ts` runs a page's saved start on Windows through PageStarts,
a real Git Bash and Node loopback listener,
its Windows job and Windows' own process table:
a stop during a crewmate's turn ending only that job,
a listener still ended after its shell exits,
and fresh content on reopening.
It runs only on Windows, in the Windows check's tests job (`.github/workflows/windows.yml`).
Its budget is 90 s per case, for a hosted Windows machine that stalls starting Git Bash and Node.

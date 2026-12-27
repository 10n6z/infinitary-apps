# The ready time's budget

This row belongs to the table of budgets in `docs/test-cohorts.md`.

| File | Depends on | Budget |
| --- | --- | --- |
| `src/core/freeze/readyTime.integration.test.ts` | the system's answer for whether the test's own main thread is ready, in stalls of 0.8 s on the real clock that begin once the recorder has run for a second; on Linux, one of them on a processor shared with three programs that never rest; on a Mac, processes of its own that start up to 15 recorders and end each as its ready thread loads a koffi that takes a tenth of a second longer, or in one case 2.3 s, past the stop's own wait of 2 s | 20 s (Mac fastest per case 3.2 s) |

# The budgets of the checks on CI's status steps

These rows belong to the table of budgets in `docs/test-cohorts.md`.

| File | Depends on | Budget |
| --- | --- | --- |
| `tests/job-order-status.test.ts` | real git in throwaway projects, and the job order step's own script run by Node in each against a stand-in for GitHub's answers on a local port | 20 s (Mac slowest case 3.2 s, its git and script runs timed outside vitest on a loaded host) |
| `tests/linux-package-status.test.ts` | the same throwaway projects and stand-in, for the Linux package step's script | 120 s, set above the rule (Linux whole file 10.4 s) |

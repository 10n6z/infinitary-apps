# The budget of the check on a request's checkout of a version

This row belongs to the table of budgets in `docs/test-cohorts.md`.

| File | Depends on | Budget |
| --- | --- | --- |
| `tests/edited-rounds-checkout.test.ts` | bash and real git, with a scratch bare repository behind a loopback stand-in for GitHub's git address | 10 s (Mac fastest 1.4 s for the same step and reads outside Vitest) |

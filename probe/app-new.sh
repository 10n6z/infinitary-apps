V="tests/worker-environments src/core/environments src/core/placed/containerApps.test.ts src/renderer/src/settings/RunsIn.test.tsx src/core/pi/insideTools.integration.test.ts src/core/routing/router.test.ts src/core/helper/cleanUp"
clean() { sed "s/\x1b\[[0-9;]*m//g"; }
pnpm exec vitest run $V 2>&1 | clean | tail -80

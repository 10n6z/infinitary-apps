#!/usr/bin/env bash
# Repeats the one journey that stops the app, each time in a session of its own, and counts hang-ups.
set -u
journey() {
  setsid --wait scripts/on-screen.sh pnpm exec playwright test --no-deps --project=application --reporter=line "$@" \
    -g 'a window opened beside a command that does not answer' /tests/e2e/run-window.spec.ts > "$RUNNER_TEMP/one.log" 2>&1
  code=$?
  cat "$RUNNER_TEMP/one.log" >> "$RUNNER_TEMP/journeys.log"
  echo "$(date -u +%T) $* code=$code $(grep -oE '[0-9]+ (passed|failed)' "$RUNNER_TEMP/one.log" | tr '\n' ' ')"
}
for i in $(seq 15); do journey --workers=1; done
for i in $(seq 5); do journey --workers=4 --repeat-each=8; done

#!/usr/bin/env bash
# diag-rule.sh OLD NEW - runs a program under each build of the keeper from a session of its own
# and counts how often the whole session was hung up.
set -u
one() {
  setsid --wait bash -c '
    keeper=$1 stopped=$2 beside=$3
    sleep 60 & held=$!
    [ "$stopped" = yes ] && kill -STOP $held
    [ "$beside" = yes ] && { "$keeper" /bin/sh -c "sleep 2" & }
    sleep 0.3
    if [ "$keeper" = none ]; then /bin/sh -c "exit 7"; else "$keeper" /bin/sh -c "exit 7"; fi
    code=$?
    sleep 0.3
    kill -KILL $held
    exit $code' one "$@" > /dev/null 2>&1
  echo $?
}
count() {
  local label=$1; shift
  for _ in $(seq 40); do one "$@" & done | sort | uniq -c | tr '\n' ';' | sed "s/^/$label: (times, exit code) /"
  echo
}
count "main keeper, a program stopped" "$1" yes no
count "main keeper, nothing stopped" "$1" no no
count "main keeper, a program stopped, another kept program running" "$1" yes yes
count "no keeper, a program stopped" none yes no
count "fixed keeper, a program stopped" "$2" yes no
count "fixed keeper, nothing stopped" "$2" no no
count "fixed keeper, a program stopped, another kept program running" "$2" yes yes

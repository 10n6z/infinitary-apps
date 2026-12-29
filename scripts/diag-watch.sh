#!/usr/bin/env bash
# Runs as root outside the runner's group. Records signals and memory, and wakes a runner something stopped.
out=$1; t=/sys/kernel/tracing
echo 'sig == 19 || sig == 9 || sig == 15' > $t/events/signal/signal_generate/filter
echo 1 > $t/events/signal/signal_generate/enable
echo 1 > $t/events/oom/mark_victim/enable
cat $t/trace_pipe > "$out/signals.log" &
n=0
while :; do
  for p in $(pgrep -f 'bin/Runner\.(Worker|Listener)'); do
    if grep -q '^State:.T' /proc/$p/status 2>/dev/null; then
      {
        echo "== $(date +%T.%N) the runner (pid $p) is stopped; every stopped process:"
        ps -eo pid,ppid,pgid,sid,stat,lstart,args | awk 'NR == 1 || $5 ~ /^T/' | cut -c1-260
        echo "-- last signals"; tail -60 "$out/signals.log"
      } >> "$out/stopped.log"
      sleep 20
      ps -eo pid,stat | awk '$2 ~ /^T/ {print $1}' | xargs -r kill -CONT
      echo "== $(date +%T) woke them" >> "$out/stopped.log"
      break
    fi
  done
  if [ $((n++ % 3)) = 0 ]; then
    echo "== $(date +%T) free=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)MB swap=$(awk '/SwapTotal/ {t=$2} /SwapFree/ {f=$2} END {print int((t-f)/1024)}' /proc/meminfo)MB procs=$(ls -d /proc/[0-9]* | wc -l) disk=$(df -m --output=avail / | tail -1 | tr -d ' ')MB load=$(cut -d' ' -f1-3 /proc/loadavg)" >> "$out/watch.log"
  fi
  sleep 1
done

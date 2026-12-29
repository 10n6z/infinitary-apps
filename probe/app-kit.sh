R=${SHARD:-docker}
kit() { node worker-environments/kit/run.ts -- node "$PWD/worker-environments/drivers/container/main.ts" --runtime $R 2>&1; echo "KIT EXIT $?"; }
kit | tail -45
sed -i 's/readonly keeper = \["--user", "0"\]/readonly keeper = []/' worker-environments/drivers/container/runtimes.ts; git diff | grep "^[+-]"
echo BREAK keeper; kit | grep -E "failed|EXIT"

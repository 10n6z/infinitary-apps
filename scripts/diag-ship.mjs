// Runs as root in a service of its own, outside the runner. It records what happens to the runner
// and uploads it by itself, so a machine whose runner is gone still tells what it saw.
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { join } from "node:path";

const [, , out, name, modules, journeys] = process.argv;
const { DefaultArtifactClient } = createRequire(join(modules, "x.js"))("@actions/artifact");
mkdirSync(out, { recursive: true });
const sh = (line, ms = 8000) => { const r = spawnSync("bash", ["-c", line], { encoding: "utf8", timeout: ms, maxBuffer: 1e8 }); return (r.stdout ?? "") + (r.stderr ?? ""); };
const note = (line) => appendFileSync(join(out, "notes.log"), `${new Date().toISOString()} ${line}\n`);
const T = "/sys/kernel/tracing";
const set = (file, text) => { try { writeFileSync(join(T, file), text); } catch (error) { note(`trace ${file}: ${error.message}`); } };
const RUNNER = 'comm ~ "Runner*" || comm ~ "hosted*" || comm ~ "provjobd*"';
set("events/signal/signal_generate/filter", `sig == 19 || sig == 9 || sig == 15 || sig == 1 || ${RUNNER}`);
set("events/signal/signal_generate/enable", "1");
set("events/sched/sched_process_exit/filter", `${RUNNER} || comm == "systemd"`);
set("events/sched/sched_process_exit/enable", "1");
set("events/syscalls/sys_enter_kill/filter", "pid == 0 || pid > 0x7fffffff");
set("events/syscalls/sys_enter_kill/enable", "1");
set("events/oom/mark_victim/enable", "1");
const into = (file) => ["ignore", openSync(join(out, file), "a"), "ignore"];
spawn("cat", [join(T, "trace_pipe")], { stdio: into("trace.log") });
spawn("bash", ["-c", "journalctl -f -n 50 -o short-iso-precise | grep --line-buffered -vE 'node\\[|diag-ship'"], { stdio: into("journal.log") });

const PARTS = [["agent", /hosted-compute-agent$/], ["listener", /bin\/Runner\.Listener run/], ["worker", /bin\/Runner\.Worker/]];
function runner() {
  const found = {};
  for (const pid of readdirSync("/proc")) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").join(" ").trim();
      const part = PARTS.find(([, test]) => test.test(args));
      if (part) found[part[0]] = `${pid}${/^State:\s+(\S)/m.exec(readFileSync(`/proc/${pid}/status`, "utf8"))[1]}`;
    } catch {}
  }
  return found;
}
// While a program of the runner's group is stopped: which it is, and each one there whose parent leads another group of the session.
function held(group) {
  const rows = new Map();
  for (const pid of readdirSync("/proc")) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const text = readFileSync(`/proc/${pid}/stat`, "utf8");
      const [state, parent, pg, sid] = text.slice(text.lastIndexOf(")") + 2).split(" ");
      rows.set(pid, { name: text.slice(text.indexOf("(") + 1, text.lastIndexOf(")")), state, parent, pg, sid });
    } catch {}
  }
  const inside = [...rows].filter(([, row]) => row.pg === group);
  const stopped = inside.filter(([, row]) => row.state === "T");
  if (!stopped.length) return;
  const links = inside.filter(([, row]) => { const above = rows.get(row.parent); return above && above.pg !== group && above.sid === row.sid; });
  appendFileSync(join(out, "held.log"), `${new Date().toISOString()} stopped=${stopped.map(([pid, row]) => `${row.name}:${pid}`)} links=${links.map(([pid, row]) => `${row.name}:${pid}<${rows.get(row.parent).name}`)}\n`);
}
const reach = (host) => new Promise((done) => {
  const socket = connect({ host, port: 443, timeout: 5000 }, () => { socket.destroy(); done("yes"); });
  socket.on("error", (error) => done(error.code ?? "error"));
  socket.on("timeout", () => { socket.destroy(); done("timeout"); });
});
const results = new URL(process.env.ACTIONS_RESULTS_URL).hostname;
const client = new DefaultArtifactClient();
let sent = 0;
async function ship(why) {
  const n = ++sent;
  writeFileSync(join(out, "now.txt"), sh("date -u +%FT%T; ps -eo pid,ppid,pgid,sid,stat,user,rss,etimes,cgroup:40,args --sort=pid | cut -c1-260; free -m; df -m /; ss -s; ip -br a; ip route; ls /tmp | head -80"));
  try { if (existsSync(journeys)) cpSync(journeys, join(out, "journeys.log")); } catch {}
  const files = readdirSync(out).map((file) => join(out, file));
  try {
    await client.uploadArtifact(`${name}-${String(n).padStart(2, "0")}-${why}`, files, out, { retentionDays: 2 });
    note(`sent ${n} ${why}`);
  } catch (error) { note(`could not send ${n} ${why}: ${String(error.message).slice(0, 200)}`); return false; }
  return true;
}
note(`watching ${JSON.stringify(runner())}`);
const first = runner();
let last = Date.now(), beat = Date.now(), net = 0, offSince = 0, was = JSON.stringify(Object.keys(first)), stoppedAt = 0, busy = false, lostSent = 0;
for (let tick = 0; ; tick++) {
  const now = Date.now();
  if (now - last > 6000) note(`this recorder itself stood still for ${now - last} ms`);
  last = now;
  const seen = runner();
  const mem = readFileSync("/proc/meminfo", "utf8");
  const free = Math.round(Number(/MemAvailable:\s+(\d+)/.exec(mem)[1]) / 1024);
  if (tick % 3 === 0 || free < 2000)
    appendFileSync(join(out, "watch.log"), `${new Date().toISOString()} free=${free}MB load=${readFileSync("/proc/loadavg", "utf8").trim()} runner=${JSON.stringify(seen)}\n`);
  if (first.agent) held(first.agent.slice(0, -1));
  const keys = JSON.stringify(Object.keys(seen));
  if (keys !== was) {
    note(`runner programs changed from ${was} to ${keys}`);
    was = keys;
    void ship("changed");
    lostSent = now;
  }
  if (Object.keys(seen).length < 3 && now - lostSent > 180_000) { lostSent = now; void ship("still-lost"); }
  if (Object.values(seen).some((state) => /[Tt]$/.test(state))) {
    if (!stoppedAt) { stoppedAt = now; note(`runner is stopped: ${JSON.stringify(seen)}`); void ship("stopped"); }
  } else stoppedAt = 0;
  if (now - net > 20_000 && !busy) {
    net = now; busy = true;
    void Promise.all([reach("github.com"), reach(results)]).then(([a, b]) => {
      busy = false;
      if (a === "yes" && b === "yes") {
        if (offSince) { note(`network is back after ${Date.now() - offSince} ms`); offSince = 0; void ship("network-back"); }
        return;
      }
      if (!offSince) offSince = Date.now();
      note(`network: github ${a}, results ${b}`);
      appendFileSync(join(out, "net.log"), `${new Date().toISOString()}\n${sh("ip a; ip route; ip rule; resolvectl status --no-pager; nft list ruleset; ss -s; conntrack -C")}\n`);
    });
  }
  if (now - beat > 120_000) { beat = now; void ship("beat"); }
  await new Promise((done) => setTimeout(done, 1000));
}

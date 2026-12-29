// Cuts a new machine's power while it lays its image, starts it again, and compares it with a whole one.
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const W = new URL("../worker-environments/", import.meta.url);
const { HyperV, gitSsh, sshLaunch } = await import(new URL("drivers/windows/hyperv.ts", W));
if (process.argv[2] === "old") copyFileSync(new URL("old-first.sh", import.meta.url), new URL("drivers/windows/guest/first.sh", W));
const state = process.env.WORKENV_DRIVER_STATE + "\\hyperv";
const runtime = new HyperV(state, new URL("drivers/windows/guest/", W));
const make = async () => {
  const name = "workenv-" + randomUUID().replaceAll("-", "");
  await runtime.create({ name, labels: { probe: "1" }, image: "docker.io/library/node:24-bookworm", arch: "amd64", cpus: 1, memoryMiB: 2048, network: "none", mounts: [], env: {}, script: "while :; do sleep 60; done", args: [] });
  return name;
};
const look = (name) => {
  const { vm } = JSON.parse(readFileSync(`${state}\\${name}\\kept.json`, "utf8")).more;
  const l = sshLaunch({ ssh: gitSsh(process.env), vm, key: `${state}\\${name}\\disk\\key` }, "C:\\Windows", ["/bin/sh", "-c", "test -e /env -o -n \"$(ls -d /env* 2>/dev/null)\" && echo laying; test -e /workenv/whole && echo whole; systemctl is-active workenv.service"]);
  try { return { vm, said: execFileSync(l.command, l.args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000 }) }; } catch (e) { return { vm, said: String(e.stdout ?? "") }; }
};
const count = async (name) => (await runtime.run(name, "find / -xdev -type f 2>/dev/null | grep -v '^/proc' | wc -l; node -v", [], true)).stdout.trim().replace("\n", " ");
const good = await make(); await runtime.start(good); const whole = await count(good); console.log("whole", whole); await runtime.remove(good);
for (let turn = 0; turn < 3; turn++) {
  const name = await make();
  const first = runtime.start(name).then(() => "started", (e) => e.message);
  let saw; for (;;) { saw = look(name); if (/laying/.test(saw.said)) break; await new Promise((r) => setTimeout(r, 200)); }
  await new Promise((r) => setTimeout(r, turn * 700));
  execFileSync("powershell.exe", ["-NoProfile", "-Command", `Stop-VM -VM (Get-VM -Id ${saw.vm}) -TurnOff -Force`]);
  console.log("cut at", JSON.stringify(saw.said));
  console.log("the first start, which turns it on again by itself:", await first);
  const again = await runtime.start(name).then(() => "started", (e) => "FAILED " + e.message);
  const now = again === "started" ? await count(name).catch((e) => "FAILED " + e.message) : "";
  console.log(process.argv[2], "turn", turn, again, now, now === whole ? "SAME" : "DIFFERS");
  await runtime.remove(name).catch((e) => console.log("remove", e.message));
}
process.exit(0);

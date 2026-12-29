// Takes the network device away from every distribution, then starts one with a network.
import { execFileSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const W = new URL("../worker-environments/", import.meta.url);
if (process.argv[2] === "old") copyFileSync(new URL("old-start.pl", import.meta.url), new URL("drivers/windows/guest/start.pl", W));
const { Wsl } = await import(new URL("drivers/windows/wsl.ts", W));
const runtime = new Wsl(process.env.WORKENV_DRIVER_STATE + "\\wsl", new URL("drivers/windows/guest/", W));
const make = async (script = "while :; do sleep 60; done") => {
  const name = "workenv-" + randomUUID().replaceAll("-", "");
  await runtime.create({ name, labels: { probe: "1" }, image: "docker.io/library/node:24-bookworm", arch: "amd64", cpus: 1, memoryMiB: 1024, network: "open", mounts: [], env: {}, script, args: [] });
  return name;
};
const one = await make(); await runtime.start(one);
const sh = (s) => { try { return execFileSync("wsl.exe", ["-d", one, "-u", "root", "--", "sh", "-c", s], { encoding: "utf8" }).trim(); } catch (e) { return "error " + e.stdout + e.stderr; } };
console.log("before", sh("ls -l /dev/net/tun")); sh("rm /dev/net/tun"); console.log("after", sh("ls -l /dev/net/tun; true"));
const two = await make();
const how = await runtime.start(two).then(() => "started", (e) => "FAILED " + e.message);
console.log(process.argv[2], how);
if (how === "started") console.log((await runtime.run(two, "cat /proc/net/route", [], true)).stdout);
console.log("device", sh("ls -l /dev/net/tun; true"));
for (const n of [one, two]) await runtime.remove(n).catch((e) => console.log("remove", e.message));
process.exit(0);

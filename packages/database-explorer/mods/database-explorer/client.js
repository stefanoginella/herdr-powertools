import { exec, hc, readTextFile, writeTextFile } from "herdr";
import { connections } from "./model.js";

export async function machineNamed(name) {
  const listed = await hc(["machine", "ls", "--json"]);
  if (listed.code) throw Error("Couldn't list the machines in Herdr. " + listed.stderr.trim());
  const machine = JSON.parse(listed.stdout).machines.find((m) => m.name === name);
  if (!machine) throw Error("Herdr has no machine named “" + name + "”. If you renamed it, add this connection again.");
  return machine;
}

// Where ssh finds the machine of a connection, and the host keys that prove it is that one. Herdr
// talks only to the herdr-core with this ID, so the keys come from the machine itself. Asked before
// every request: a name can pass to another machine, also while a tab is closed.
async function hostOf({ Machine, MachineID }) {
  const name = "“" + Machine + "”";
  const machine = await machineNamed(Machine);
  if (machine.id !== MachineID)
    throw Error(name + " is a different machine in Herdr now. Forget this connection and add it again.");
  if (machine.via) throw Error("Herdr reaches " + name + " with a custom command. Database Explorer needs ssh.");
  if (machine.state !== "connected")
    throw Error("Herdr is not connected to " + name + (machine.why ? ": " + machine.why : ". Connect it, then try again."));
  const read = ["-c", "cat /etc/ssh/ssh_host_*_key.pub"];
  const keys = await exec("sh", read, { on: MachineID, timeout: 4000 }).catch((e) => ({ stdout: "", stderr: e.message }));
  if (!keys.stdout.trim()) throw Error("Couldn't read the SSH host keys of " + name + " in /etc/ssh. " + keys.stderr.trim());
  return { Target: machine.target, Keys: keys.stdout };
}

export async function request(payload, task = {}) {
  const machine = payload.Conn?.Machine;
  // The keyring is on this computer: saving and forgetting a password reach no machine.
  const Host = machine && !["save", "forget"].includes(payload.Action) ? await hostOf(payload.Conn) : undefined;
  // A private temporary directory keeps SQL and passwords out of process arguments.
  let path;
  try {
    path = (await exec("herdr-db", ["new"])).stdout.trim();
  } catch {
    throw Error("Install herdr-db on PATH. See Database Explorer setup in the Power Tools docs.");
  }
  if (!path) throw Error("Couldn't create database request");
  // An older helper ignores Machine and would ask this computer's port. It refuses this action.
  const text = JSON.stringify(machine ? { ...payload, Host, Action: "machine:" + payload.Action } : payload);
  let result;
  try {
    await writeTextFile(path, text, null);
    task.path = path;
    if (task.cancelled) await writeTextFile(path + ".cancel", "", null);
    task.inFlight = true;
    const response = await exec("herdr-db", [path], { timeout: 20000 });
    if (response.code) throw Error("Database helper stopped. Check the database before retrying a write.");
    result = JSON.parse(response.stdout);
    task.inFlight = false;
  } catch (error) {
    // The helper normally unlinks the request before processing it. If launch failed,
    // blank only our own snapshot, including a partial write. Never recreate a consumed file.
    try {
      const remaining = await readTextFile(path);
      if (remaining && text.startsWith(remaining)) await writeTextFile(path, "", remaining);
    } catch {
      throw Error("Database request failed. Check the database and temporary request file before retrying: " + path);
    }
    throw error;
  } finally {
    task.path = null;
  }
  if (machine && result.Error === "unknown action") throw Error("Rebuild herdr-db to use databases on another machine");
  if (result.Error) throw Error(result.Error);
  return result;
}

// Best effort: the helper stops when it sees the file beside its request.
export function cancel(task) {
  if (!task) return;
  task.cancelled = true;
  if (task.path) writeTextFile(task.path + ".cancel", "", null).catch(() => {});
}

// Keep Docker's binding arrays intact. A service with several distinct eligible
// ports needs an explicit choice through Add a server.
function published(bindings) {
  if (!Array.isArray(bindings)) return "";
  const ports = new Set();
  for (const { HostIp, HostPort } of bindings) {
    if (HostIp !== "127.0.0.1" && HostIp !== "0.0.0.0") continue;
    if (!/^[1-9]\d{0,4}$/.test(HostPort) || Number(HostPort) > 65535) return "";
    ports.add(HostPort);
  }
  return ports.size === 1 ? [...ports][0] : "";
}

function containerRow(line) {
  const [root, project, name, ports, image] = line.split("\t").map((field) => JSON.parse(field));
  return [root, project, name, published(ports?.["3306/tcp"]), published(ports?.["5432/tcp"]), image];
}

// `folders`: where the space's terminals are (spaceFolders() in model.js). `machine`: the
// space's, when it is not this computer. Docker is asked there, and its own home folder counts.
export async function discover(folders, home, machine) {
  if (!folders.length) return [];
  const MachineID = machine && (await machineNamed(machine)).id;
  const on = machine ? { on: MachineID } : {};
  const labels = ["com.ddev.approot", "com.docker.compose.project.working_dir"];
  const format = [
    ...labels.map((l) => '{{json (index .Config.Labels "' + l + '")}}'),
    "{{json .Name}}",
    "{{json .NetworkSettings.Ports}}",
    "{{json .Config.Image}}",
  ].join("\t");
  const list = await exec("docker", ["ps", "-q"], { ...on, timeout: 4000 });
  const ids = list.stdout
    .trim()
    .split(/\s+/)
    .filter((id) => /^[a-f0-9]+$/.test(id));
  if (!ids.length) return [];
  const result = await exec("docker", ["inspect", "--format", format, ...ids], { ...on, timeout: 5000 });
  if (machine) home = (await exec("sh", ["-c", 'printf %s "$HOME"'], { ...on, timeout: 4000 })).stdout;
  // Only consult the Linux mount table when /mnt could affect the match.
  let mounts = null;
  if (folders.some((f) => f.startsWith("/mnt/"))) {
    const info = await readTextFile("/proc/self/mountinfo", on).catch(() => null);
    if (info) {
      mounts = new Set(
        info
          .trim()
          .split("\n")
          .map((line) =>
            line.split(" ")[4]?.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8))),
          ),
      );
    }
  }
  const found = connections(folders, result.stdout.trimEnd().split("\n").map(containerRow), home, mounts);
  return machine ? found.map((c) => ({ ...c, Machine: machine, MachineID })) : found;
}

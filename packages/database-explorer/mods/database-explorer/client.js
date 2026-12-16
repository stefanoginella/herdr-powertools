import { exec, writeTextFile } from "herdr";
import { connections } from "./model.js";

export async function request(payload, task = {}) {
  // A private temporary directory keeps SQL and passwords out of process arguments.
  let path;
  try {
    path = (await exec("herdr-db", ["new"])).stdout.trim();
  } catch {
    throw Error("Install herdr-db on PATH. See Database Explorer setup in the Power Tools docs.");
  }
  if (!path) throw Error("Could not create database request");
  await writeTextFile(path, JSON.stringify(payload), null);
  task.path = path;
  if (task.cancelled) await writeTextFile(path + ".cancel", "", null);
  const response = await exec("herdr-db", [path], { timeout: 20000 });
  if (response.code) throw Error("Database helper stopped. Check the database before retrying a write.");
  const result = JSON.parse(response.stdout);
  if (result.Error) throw Error(result.Error);
  return result;
}

// Best effort: the helper stops when it sees the file beside its request.
export function cancel(task) {
  if (!task) return;
  task.cancelled = true;
  if (task.path) writeTextFile(task.path + ".cancel", "", null).catch(() => {});
}

// `folders`: where the space's terminals are (spaceFolders() in model.js).
export async function discover(folders, home) {
  if (!folders.length) return [];
  const labels = ["com.ddev.approot", "com.docker.compose.project.working_dir"];
  const port = (n) =>
    '{{range (index .NetworkSettings.Ports "' +
    n +
    '/tcp")}}{{if or (eq .HostIp "127.0.0.1") (eq .HostIp "0.0.0.0")}}{{.HostPort}}{{end}}{{end}}';
  const format = [
    ...labels.map((l) => '{{index .Config.Labels "' + l + '"}}'),
    "{{.Name}}",
    port(3306),
    port(5432),
    "{{.Config.Image}}",
  ].join("\t");
  const list = await exec("docker", ["ps", "-q"], { timeout: 4000 });
  const ids = list.stdout
    .trim()
    .split(/\s+/)
    .filter((id) => /^[a-f0-9]+$/.test(id));
  if (!ids.length) return [];
  const result = await exec("docker", ["inspect", "--format", format, ...ids], { timeout: 5000 });
  return connections(
    folders,
    result.stdout
      .trimEnd()
      .split("\n")
      .map((line) => line.split("\t")),
    home,
  );
}

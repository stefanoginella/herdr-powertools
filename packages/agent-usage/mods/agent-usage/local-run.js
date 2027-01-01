// Herdr keeps the installed mod on Windows even when local commands run in WSL.
import { appHome, exec, settings } from "herdr";
import { sh } from "./sh.js";

export const collectorPath = () => `${appHome()}/mods/agent-usage/collect.mjs`;
export const scriptPath = (name) => `${appHome()}/mods/agent-usage/${name}`;

// One launch keeps conversion and execution under the same timeout. Pass the
// path and flags as separate arguments, including spaces and shell characters.
const WSL = `file=$(wslpath -a -u "$1") || exit 1
case "$file" in /*) ;; *) echo "wslpath did not return an absolute script path" >&2; exit 1 ;; esac
shift
exec node "$file" "$@"`;

export function runLocalScript(name, flags, timeout) {
  const file = scriptPath(name);
  if (!settings()?.wsl) return exec("node", [file, ...flags], { timeout });
  return sh(["-c", WSL, "sh", file.replaceAll("/", "\\"), ...flags], { timeout });
}

export function runLocal(flags, timeout) {
  return runLocalScript("collect.mjs", flags, timeout);
}

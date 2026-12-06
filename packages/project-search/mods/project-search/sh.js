// `sh` on every computer: `exec("sh", args, options)` that also works on Windows.
//
// Herdr's `exec` on Windows starts programs from the Windows PATH, where there is no `sh`: Git
// for Windows keeps it in its own `usr/bin`, on the PATH only inside Git Bash. So on this
// computer, on Windows and outside Herdr's WSL mode, the shell is Git's `sh.exe`, found once by
// where `git --exec-path` says Git is. Started from Windows it doesn't put its own `/usr/bin`
// on the PATH, where `mv`, `cp`, `cksum` and the rest are: a first `sh` does that and runs the
// caller's arguments, unchanged, in a second one. Windows paths (`C:/x`, `C:\x`) work as
// arguments as they are.
//
// On another machine (`on`), on macOS and Linux, and in WSL mode (where `exec` runs in Linux)
// this is `exec("sh", ...)` itself. Without Git it is too, and rejects as `exec` does ("program
// not found"), so callers keep their fallbacks.
//
// The same file is in agent-usage, file-explorer, git-diff, git-panel, go-to-file,
// project-search and spaces-sidebar (a mod imports from its own folder only): keep them the same.
import { exec, settings, window } from "herdr";

const BOOT = 'PATH="/usr/bin:$PATH"; export PATH; exec sh "$@"';

// Git's sh.exe on this computer, or null: one search for the whole run of the mod.
let found = null;

async function works(path) {
  try {
    return (await exec(path, ["-c", "exit 0"], { timeout: 10000 })).code === 0;
  } catch {
    return false;
  }
}

async function search() {
  const places = [];
  try {
    // "C:/Program Files/Git/mingw64/libexec/git-core": Git's folder is three up.
    const r = await exec("git", ["--exec-path"], { timeout: 10000 });
    const at = r.code === 0 ? r.stdout.trim().replace(/\\/g, "/") : "";
    const root = at.replace(/\/[^/]+\/libexec\/git-core\/?$/i, "");
    if (root && root !== at) places.push(`${root}/usr/bin/sh.exe`, `${root}/bin/sh.exe`);
  } catch { /* no git on the PATH */ }
  places.push("C:/Program Files/Git/usr/bin/sh.exe", "C:/Program Files (x86)/Git/usr/bin/sh.exe");
  for (const p of places) if (await works(p)) return p;
  return null;
}

// Whether `exec` needs Git's shell for this call.
export const needsGit = (on) => !on && window()?.platform === "windows" && !settings()?.wsl;

export async function sh(args, options = {}) {
  if (!needsGit(options.on)) return exec("sh", args, options);
  found ??= search();
  const path = await found;
  if (!path) {
    found = null; // Git may be installed later: look again next time
    return exec("sh", args, options);
  }
  return exec(path, ["-c", BOOT, "sh", ...args], options);
}

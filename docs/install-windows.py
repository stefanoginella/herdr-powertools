"""Install Power Tools into the Herdr app on Windows, from this checkout.

    py -3 docs\\install-windows.py            install or update, then switch to the layout
    py -3 docs\\install-windows.py --no-switch

1. Checks what the tools need: Git for Windows (its sh.exe runs the mods' scripts), Node
   (Agent Usage), ripgrep (Project Search, Go to File). `gh` is optional (the Git panel's
   GitHub marks).
2. Copies every packaged mod and the layout into the Herdr home (docs/sync-mods.py), except
   Spotify Mini, which works on macOS only: without it the layout hides its block by itself.
3. Merges keys.windows.json into the home's keys.json: a key the person already binds keeps
   its action, and is listed. The old file is kept as keys.json.bak-powertools.
4. Runs `herdr-app check` on each mod, then switches the window to the layout. Ctrl+Shift+L
   switches back; the person's own layout is never changed.

Run it again to update after a `git pull`.
"""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SKIP = ["spotify-mini"]
LAYOUT = "herdr-powertools"


def default_home():
    return Path(os.environ.get("HERDR_APP_HOME") or "~/.config/herdr-app").expanduser()


def git_sh():
    """Git for Windows' sh.exe, found as the mods find it (sh.js): beside `git --exec-path`."""
    try:
        at = subprocess.check_output(["git", "--exec-path"], text=True).strip().replace("\\", "/")
    except (OSError, subprocess.CalledProcessError):
        at = ""
    places = []
    if at.lower().endswith("/libexec/git-core"):
        root = at.rsplit("/", 3)[0]
        places += [f"{root}/usr/bin/sh.exe", f"{root}/bin/sh.exe"]
    places += ["C:/Program Files/Git/usr/bin/sh.exe", "C:/Program Files (x86)/Git/usr/bin/sh.exe"]
    return next((p for p in places if Path(p).is_file()), None)


def requirements():
    """(missing and needed, missing and optional), each a list of lines."""
    needed, optional = [], []
    if not shutil.which("git") or not git_sh():
        needed.append("Git for Windows (https://git-scm.com/download/win): the mods run their file and Git scripts with its sh.exe")
    if not shutil.which("node"):
        needed.append("Node.js 18+ (https://nodejs.org): Agent Usage")
    if not shutil.which("rg"):
        needed.append("ripgrep (https://github.com/BurntSushi/ripgrep/releases, rg.exe on the PATH): Project Search and Go to File")
    if not shutil.which("gh"):
        optional.append("GitHub CLI (https://cli.github.com): the Git panel's GitHub marks and failed CI steps")
    if not shutil.which("herdr-app"):
        needed.append("herdr-app on the PATH: install the Herdr app and start it once")
    return needed, optional


def merge_keys(home):
    """keys.windows.json into the home's keys.json, keeping every key the person binds."""
    ours = json.loads((ROOT / "keys.windows.json").read_text(encoding="utf-8"))
    path = home / "keys.json"
    text = path.read_text(encoding="utf-8") if path.is_file() else "{}"
    theirs = json.loads(text or "{}")
    added, kept = [], []
    for section, bindings in ours.items():
        have = theirs.setdefault(section, {})
        for key, action in bindings.items():
            if key not in have:
                have[key] = action
                added.append(f"{section}: {key} -> {action}")
            elif have[key] != action:
                kept.append(f"{section}: {key} stays {have[key]!r} (Power Tools: {action})")
    if added:
        backup = home / "keys.json.bak-powertools"
        if path.is_file() and not backup.exists():
            shutil.copy2(path, backup)
        tmp = path.with_name(".keys.json.powertools")
        tmp.write_text(json.dumps(theirs, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
        os.replace(tmp, path)
    return added, kept


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--home", type=Path, default=default_home(), help="the Herdr home (default: $HERDR_APP_HOME, else ~/.config/herdr-app)")
    parser.add_argument("--no-switch", action="store_true", help="install without switching the window to the layout")
    args = parser.parse_args()
    if os.name != "nt":
        parser.exit(2, "This installer is for Windows. On macOS and Linux, follow the README's Install.\n")
    home = args.home.expanduser().resolve()
    if not (home / "layouts").is_dir():
        parser.exit(1, f"No Herdr home at {home}: start the Herdr app once, or pass --home\n")

    needed, optional = requirements()
    for line in optional:
        print(f"optional, not found: {line}")
    if needed:
        for line in needed:
            print(f"needed, not found: {line}", file=sys.stderr)
        parser.exit(1, "Install what is missing, then run this again.\n")

    sync = [sys.executable, str(ROOT / "docs" / "sync-mods.py"), "--home", str(home)]
    for mod in SKIP:
        sync += ["--skip", mod]
    subprocess.run(sync, check=True)

    added, kept = merge_keys(home)
    print(f"keys.json: {len(added)} shortcut(s) added" + (", the old file kept as keys.json.bak-powertools" if added else ""))
    for line in kept:
        print(f"  {line}")

    failed = []
    for manifest in sorted(ROOT.glob("packages/*/mods/*/mod.json")):
        name = manifest.parent.name
        if name in SKIP:
            continue
        r = subprocess.run(["herdr-app", "check", str(home / "mods" / name)], capture_output=True, text=True)
        if r.returncode:
            failed.append(name)
            print(f"check failed: {name}\n{r.stdout}{r.stderr}", file=sys.stderr)
    if failed:
        parser.exit(1, f"{len(failed)} mod(s) failed herdr-app check: {', '.join(failed)}\n")
    print("Every mod passed herdr-app check.")

    if not args.no_switch:
        subprocess.run(["herdr-app", "do", "layout.switch", "--name", LAYOUT], check=False)
        print(f"Switched to {LAYOUT}. Ctrl+Shift+L switches layouts; your own layout is unchanged.")


if __name__ == "__main__":
    main()

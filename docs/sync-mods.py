"""Copy the packaged mods and the layout into a Herdr home for local development."""

import argparse
from fnmatch import fnmatch
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]
EXCLUDE = (".*", "*.d.ts", "jsconfig.json", "node_modules", "__pycache__")
LAYOUT = Path("layouts/herdr-powertools.json")
# A home's own executable, run after each sync (a personal layout built on this one, say).
HOOK = "post-sync"


def default_home():
    return Path(os.environ.get("HERDR_APP_HOME") or "~/.config/herdr-app").expanduser()


def sources(skip=()):
    mods = {}
    for manifest in sorted((ROOT / "packages").glob("*/mods/*/mod.json")):
        source = manifest.parent
        if source.name in skip:
            continue
        if source.name in mods:
            raise ValueError(f"More than one package contains {source.name}")
        mods[source.name] = source
    if not mods:
        raise ValueError("No packaged mods found")
    return mods


def stat_of(path):
    st = path.stat()
    return (st.st_ino, st.st_size, st.st_mtime_ns, st.st_mode)


def snapshot(mods):
    files = {}
    for source in mods.values():
        for folder, dirs, names in os.walk(source):
            dirs[:] = [name for name in dirs if included(name)]
            for name in filter(included, names):
                path = Path(folder, name)
                try:
                    files[path] = stat_of(path)
                except FileNotFoundError:
                    continue  # An editor can replace a file during a scan.
    try:
        files[ROOT / LAYOUT] = stat_of(ROOT / LAYOUT)
    except FileNotFoundError:
        pass
    return files


def included(name):
    return not any(fnmatch(name, pattern) for pattern in EXCLUDE)


def mirror(source, dest, dry_run=False):
    """rsync -rc --delete-after with EXCLUDE, in Python, for a machine without rsync (Windows).

    Copies every file whose content differs, then deletes what the source no longer has.
    Excluded names are neither copied nor deleted, as with rsync's --exclude. Returns
    rsync-like lines, one per change."""
    changes, wanted = [], set()
    for folder, dirs, names in os.walk(source):
        dirs[:] = sorted(name for name in dirs if included(name))
        rel = Path(folder).relative_to(source)
        for name in dirs:
            wanted.add(rel / name)
            if not (dest / rel / name).is_dir():
                changes.append(f"cd+++++++++ {(rel / name).as_posix()}/")
                if not dry_run:
                    (dest / rel / name).mkdir(parents=True, exist_ok=True)
        for name in sorted(filter(included, names)):
            wanted.add(rel / name)
            src, dst = Path(folder, name), dest / rel / name
            if dst.is_file() and not dst.is_symlink() and dst.read_bytes() == src.read_bytes():
                continue
            changes.append(f"{'>f+++++++++' if not dst.exists() else '>fc.......'} {(rel / name).as_posix()}")
            if not dry_run:
                if dst.is_dir() and not dst.is_symlink():
                    shutil.rmtree(dst)
                elif dst.exists() or dst.is_symlink():
                    dst.unlink()
                # Whole file at once: Herdr reloads a mod as soon as one of its files changes.
                stage = dst.with_name(f".sync-{name}")
                shutil.copy2(src, stage)
                os.replace(stage, dst)
    if dest.is_dir():
        for folder, dirs, names in os.walk(dest, topdown=False):
            rel = Path(folder).relative_to(dest)
            if any(not included(part) for part in rel.parts):
                continue
            for name in [*names, *dirs]:
                if not included(name) or (rel / name) in wanted:
                    continue
                changes.append(f"*deleting   {(rel / name).as_posix()}")
                if not dry_run:
                    target = dest / rel / name
                    shutil.rmtree(target) if target.is_dir() and not target.is_symlink() else target.unlink()
    return changes


def rsync_command(rsync):
    command = [rsync, "-rcp", "--delete-after", "--delay-updates", "--itemize-changes"]
    command.extend(f"--exclude={pattern}" for pattern in EXCLUDE)
    return command


def layout_differs(home):
    dest = home / LAYOUT
    return dest.is_symlink() or not dest.is_file() or dest.read_bytes() != (ROOT / LAYOUT).read_bytes()


def check(mods, home, rsync):
    """What differs in <home> from the checkout, each with what a sync would change."""
    stale = {}
    for name, source in mods.items():
        dest = home / "mods" / name
        if dest.is_symlink() or not dest.is_dir():
            stale[f"mods/{name}"] = ["no copy"]
            continue
        if rsync:
            out = subprocess.check_output(
                [*rsync_command(rsync), "--dry-run", str(source) + "/", str(dest) + "/"], text=True
            )
            lines = [line for line in out.splitlines() if line.strip()]
        else:
            lines = mirror(source, dest, dry_run=True)
        if lines:
            stale[f"mods/{name}"] = lines
    if layout_differs(home):
        stale[str(LAYOUT)] = ["not the checkout's file"]
    return stale


def key_differences(home):
    """The checkout's shortcuts the home binds to something else, or not at all."""
    try:
        ours = json.loads((ROOT / "keys.json").read_text(encoding="utf-8"))
        theirs = json.loads((home / "keys.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [
        f"{section}: {key}"
        for section, bindings in ours.items()
        for key, action in bindings.items()
        if theirs.get(section, {}).get(key) != action
    ]


def sync(mods, home, rsync):
    if not home.is_dir():
        raise ValueError(f"No Herdr home at {home}: start Herdr once, or pass --home")
    runtime = home / "mods"
    if runtime.is_symlink():
        raise ValueError(f"Expected a real directory at {runtime}")
    runtime.mkdir(exist_ok=True)
    for name in mods:
        dest = runtime / name
        if dest.is_symlink() or (dest.exists() and not dest.is_dir()):
            raise ValueError(f"Expected a real directory at {dest}")

    for name, source in mods.items():
        dest = runtime / name

        def copy_to(folder):
            if not rsync:
                return "\n".join(mirror(source, folder))
            return subprocess.check_output(
                [*rsync_command(rsync), str(source) + "/", str(folder) + "/"], text=True
            )

        if dest.exists():
            changed = copy_to(dest)
        else:
            # Let Herdr see the new mod only once its manifest and files are ready.
            with tempfile.TemporaryDirectory(prefix=".sync-", dir=runtime) as stage:
                folder = Path(stage) / name
                folder.mkdir()
                changed = copy_to(folder)
                folder.rename(dest)
        if changed:
            print(f"Synced {name}", flush=True)

    if layout_differs(home):
        dest = home / LAYOUT
        if dest.is_symlink():
            raise ValueError(f"Expected a real file at {dest}")
        dest.parent.mkdir(exist_ok=True)
        # Herdr reads the layout as soon as it changes: give it the whole file at once.
        with tempfile.NamedTemporaryFile(prefix=".sync-", dir=dest.parent, delete=False) as stage:
            stage.write((ROOT / LAYOUT).read_bytes())
        os.replace(stage.name, dest)
        print(f"Synced {LAYOUT}", flush=True)

    hook = home / HOOK
    # Windows has no executable bit: there a post-sync is run by Git Bash's sh.
    if hook.is_file() and os.name == "nt" and shutil.which("sh"):
        result = subprocess.run([shutil.which("sh"), str(hook)], cwd=home, env={**os.environ, "POWERTOOLS_REPO": str(ROOT)})
        if result.returncode:
            print(f"{hook} failed ({result.returncode})", file=sys.stderr, flush=True)
    elif hook.is_file() and os.access(hook, os.X_OK):
        result = subprocess.run([str(hook)], cwd=home, env={**os.environ, "POWERTOOLS_REPO": str(ROOT)})
        if result.returncode:
            print(f"{hook} failed ({result.returncode})", file=sys.stderr, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", type=Path, default=default_home(),
                        help="destination app home (default: $HERDR_APP_HOME, else ~/.config/herdr-app)")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--watch", action="store_true", help="sync when the sources change")
    mode.add_argument("--check", action="store_true", help="change nothing; fail if a copy differs from the checkout")
    parser.add_argument("--skip", action="append", default=[], metavar="MOD",
                        help="leave this mod out (spotify-mini, which works on macOS only); repeatable")
    args = parser.parse_args()
    # rsync where there is one; else the same mirror in Python (Windows has no rsync).
    rsync = shutil.which("rsync")
    home = args.home.expanduser().resolve()
    if home == ROOT:
        parser.error("the checkout is not a Herdr home: pass --home, or set HERDR_APP_HOME")

    try:
        mods = sources(args.skip)
        if args.check:
            stale = check(mods, home, rsync)
            for name, lines in stale.items():
                print(f"{name} in {home} differs from the checkout:", file=sys.stderr)
                for line in lines[:10]:
                    print(f"  {line}", file=sys.stderr)
                if len(lines) > 10:
                    print(f"  and {len(lines) - 10} more", file=sys.stderr)
            if stale:
                parser.exit(1, "Run python3 docs/sync-mods.py to copy the checkout into the Herdr home.\n")
            differences = key_differences(home)
            if differences:
                print(f"note: {home / 'keys.json'} binds {len(differences)} of keys.json's shortcuts differently:",
                      file=sys.stderr)
                for line in differences[:10]:
                    print(f"  {line}", file=sys.stderr)
            return
        previous = snapshot(mods) if args.watch else None
        sync(mods, home, rsync)
        if args.watch:
            print("Watching the packaged mods and the layout. Press Ctrl+C to stop.", flush=True)
            while True:
                time.sleep(1)
                mods = sources(args.skip)
                current = snapshot(mods)
                if current != previous:
                    sync(mods, home, rsync)
                    previous = current
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()

"""Check the helpers shipped in more than one standalone mod."""
from pathlib import Path
import argparse
import sys

PACKAGES = Path(__file__).resolve().parents[1] / "packages"
# Herdr imports only from the current mod. Author the shared panel once
# in agent-usage, then ship the same modules with Power Tools Settings.
USAGE_PANEL = (
    "usage-agents.js", "usage-mode.js", "model-rules.js", "usage-icon.js", "subscriptions.js",
    "settings.js", "settings-ui.js", "settings-collection.js",
    "forecast-schedule.js", "settings-forecast.js", "settings-models.js", "settings-subscriptions.js",
)

# The builders of the controls. The first mod holds the source.
CONTROLS = ("database-explorer", "agent-usage", "back-and-forward", "file-editor", "file-explorer", "git-diff", "git-panel",
            "go-to", "go-to-file", "issues", "machine-stats", "mark-agents-unread", "powertools-settings", "project-search", "quick-actions",
            "spaces-sidebar", "spotify-mini")

COPIES = {
    **{file: {"agent-usage", "powertools-settings"} for file in USAGE_PANEL},
    "controls.js": set(CONTROLS),
    "alias.js": {"powertools-settings", "hide-names", "tabs-names", "pane-names", "toast-names", "spaces-sidebar", "mark-agents-unread", "agent-usage", "back-and-forward", "side-names", "machine-stats", "go-to"},
    "fieldkeys.js": {"file-editor", "project-search", "go-to-file", "go-to", "database-explorer"},
    "attention.js": {"mark-agents-unread", "go-to"},
    "remote.js": {"file-editor", "project-search"},
    "external-apps.js": {"file-explorer", "project-search", "spaces-sidebar"},
    "app-config.js": {"file-explorer", "project-search", "spaces-sidebar", "powertools-settings"},
    "git-guard.js": {"git-panel", "git-diff"},
    "git-path.js": {"git-panel", "git-diff", "powertools-settings"},
    "goodie.js": {"tabs-names", "pane-names"},
    "syntax.js": {"file-editor", "git-diff"},
    "wrap.js": {"file-editor", "git-diff"},
    "sh.js": {"agent-usage", "file-editor", "file-explorer", "git-diff", "git-panel", "go-to-file", "mark-agents-unread", "project-search", "spaces-sidebar", "machine-stats", "pane-menu"},
    "stats-row.js": {"machine-stats", "spaces-sidebar"},
    # The icons stats-row.js draws: svg() reads a mod's pictures from its own folder.
    **{f"stat-{name}.svg": {"machine-stats", "spaces-sidebar"} for name in ("cpu", "gpu", "ram", "disk", "power", "temp")},
    "shortcut.js": {"spaces-sidebar", "mark-agents-unread", "file-editor", "file-explorer", "pane-menu", "spotify-mini", "tabs-names", "pane-names",
                    "back-and-forward", "quick-actions", "project-search"},
    # The agent rows, their menu, unread marks and instant pins: drawn by the agents list, and by the
    # spaces sidebar under each space while the layout's Agents option is "spaces".
    **{name: {"mark-agents-unread", "spaces-sidebar"} for name in ("agent-row.js", "agent-menu.js", "agent-pins.js", "unread.js", "read.svg", "unread.svg", "tasks.js", "task-data.js", "task-processes.mjs")},
}


def copy(source, target):
    data = source.read_bytes()
    if not target.exists() or target.read_bytes() != data:
        target.write_bytes(data)


def check():
    errors = []
    for name, required in COPIES.items():
        files = sorted(PACKAGES.glob(f"*/mods/*/{name}"))
        present = {path.parent.name for path in files}
        for mod in sorted(required - present):
            errors.append(f"Missing {name} in {mod}")
        for path in files[1:]:
            if path.read_bytes() != files[0].read_bytes():
                errors.append(f"{path.relative_to(PACKAGES)} differs from {files[0].relative_to(PACKAGES)}")
    return errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sync-usage", action="store_true", help="refresh the packaged Agent Usage panel in Power Tools Settings")
    parser.add_argument("--sync-controls", action="store_true", help="refresh the copies of controls.js from Database Explorer's")
    args = parser.parse_args()
    if args.sync_usage:
        source = PACKAGES / "agent-usage/mods/agent-usage"
        target = PACKAGES / "powertools-settings/mods/powertools-settings"
        for name in (*USAGE_PANEL, "alias.js"):
            copy(source / name, target / name)
    if args.sync_controls:
        source, *others = [PACKAGES / f"{mod}/mods/{mod}/controls.js" for mod in CONTROLS]
        for target in others:
            copy(source, target)
    problems = check()
    for problem in problems:
        print(problem, file=sys.stderr)
    sys.exit(bool(problems))

#!/bin/bash
# Capture only the Copilot commit-writer picker and editable draft, in a fresh sandbox.
#   docs/screenshots/copilot-commit.sh
# For recaptures, HERDR_SHOTS_OUTPUT may name another folder; existing images are never replaced.
# The Copilot CLI below is a demo stub: no model, credentials or network calls are used.
set -euo pipefail
export HERDR_SHOTS_DIR=${HERDR_SHOTS_DIR:-/tmp/herdr-app-demo-copilot-$$}
export HERDR_SHOTS_SESSION=${HERDR_SHOTS_SESSION:-cp$$}
export HERDR_SHOTS_SOCKET=${HERDR_SHOTS_SOCKET:-/tmp/hcp-$$.sock}
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
OUT=${HERDR_SHOTS_OUTPUT:-$REPO/docs/images}
case "$DEMO" in /*herdr-app-demo*) ;; *) echo 'Use a fresh absolute HERDR_SHOTS_DIR containing herdr-app-demo.' >&2; exit 1 ;; esac
[ ! -e "$DEMO" ] || { echo "Sandbox already exists: $DEMO" >&2; exit 1; }
for name in copilot-commit-picker copilot-commit-draft; do
  [ ! -e "$OUT/$name.png" ] || { echo "Image already exists: $OUT/$name.png" >&2; exit 1; }
done
# launch.sh passes this directory to both the window and its private core.
export TMPDIR="$(mktemp -d /tmp/hpt-XXXXXX)/"
mkdir -p "$DEMO/bin" "$DEMO/raw" "$A/mods" "$A/layouts" "$R/src" "$DEMO/state" "$OUT"
app_pid=
cleanup() {
  quit_sandbox
  [ -z "$app_pid" ] || wait "$app_pid" || true
  rm -rf "$DEMO" "${TMPDIR%/}"
}
trap cleanup EXIT
for program in herdr-app hc; do ln -s "$(real "$program")" "$DEMO/bin/$program"; done
# Never let a model CLI or GitHub helper resolve to the owner's installation.
cat > "$DEMO/bin/copilot" <<'SH'
#!/bin/sh
if [ "$1 $2 $3" = 'mcp list --json' ]; then
  printf '%s\n' '{"mcpServers":{}}'
  exit 0
fi
[ "$1" = '-p' ] || exit 1
printf '%s\n' 'demo generation; no model call' >> "$HOME/copilot-demo.log"
printf '%s\n' 'feat(git): add Copilot commit-message writers' '' \
  'Offer Auto and GPT-5.3 Codex alongside Claude and Codex.' \
  'Keep generated messages editable before committing.'
SH
for program in claude codex gh; do printf '#!/bin/sh\nexit 1\n' > "$DEMO/bin/$program"; done
chmod +x "$DEMO"/bin/copilot "$DEMO"/bin/claude "$DEMO"/bin/codex "$DEMO"/bin/gh
cp -R "$REPO/packages/git-panel/mods/git-panel" "$A/mods/git-panel"
cp -R "$SHOTS/stage" "$A/mods/stage"
# As in build.sh: only sandbox copies report the minimized window as active/visible.
grep -rlE '(window|app)\(\)\?\.(active|visible)' "$A/mods" --include='*.js' | while read -r file; do
  sed -i '' -E \
    -e 's/(window|app)\(\)\?\.(active|visible) === false/false/g' \
    -e 's/(window|app)\(\)\?\.(active|visible) !== false/true/g' \
    -e 's/!(window|app)\(\)\?\.(active|visible)/false/g' \
    -e 's/(window|app)\(\)\?\.(active|visible)/true/g' "$file"
done
node - "$SHOTS/settings.json" "$A" "$R" <<'JS'
const fs = require('node:fs');
const [fixture, app, root] = process.argv.slice(2);
const settings = JSON.parse(fs.readFileSync(fixture, 'utf8'));
Object.assign(settings, { zoom: 1.5, font: 'JetBrains Mono', sounds: { enabled: false } });
fs.writeFileSync(`${app}/settings.json`, JSON.stringify(settings));
fs.writeFileSync(`${app}/layouts/copilot-demo.json`, JSON.stringify({
  id: 'root', type: 'block', title: 'Commit writers demo', titlebar: 'none',
  background: 'chrome', content: { mod: 'git-panel', props: { root } }
}));
fs.writeFileSync(`${app}/shared.json`, JSON.stringify({
  layout: 'copilot-demo', 'frame.welcomed': 'finished'
}));
JS
printf '{"last_run":"%s","presented":[]}\n' "$(herdr-app --version | awk '{ print $2 }')" > "$A/update-notes.json"
at=$(/usr/bin/osascript -e 'tell application "Finder" to get bounds of window of desktop' 2>/dev/null | awk -F', ' 'NF == 4 { print $3 - 120 ".0," $4 - 90 ".0" }' || true)
printf '{"state":"windowed","bounds":[%s,900.0,650.0]}\n' "${at:-60.0,40.0}" > "$A/window.json"
# Only fictional repository content, identities and history can appear in the shots.
while read -r variable; do unset "$variable"; done < <(git rev-parse --local-env-vars)
# Ignore the caller's Git configuration and never install or run fixture hooks.
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null GIT_CONFIG_NOSYSTEM=1
git -C "$R" init -q -b main --template=
git -C "$R" config core.hooksPath /dev/null
git -C "$R" config user.name 'Demo Developer'
git -C "$R" config user.email 'demo@example.com'
cat > "$R/src/commit-writers.js" <<'JS'
export const writers = [
  'Claude · Haiku', 'Claude · Sonnet',
  'Codex · GPT-6 Luna', 'Codex · GPT-6.1 Terra',
];
JS
git -C "$R" add src/commit-writers.js
git -C "$R" commit -q -m 'feat(git): offer Claude and Codex commit writers'
printf '%s\n' 'export const editable = true;' > "$R/src/commit-draft.js"
git -C "$R" add src/commit-draft.js
git -C "$R" commit -q -m 'feat(git): keep generated commit messages editable'
cat > "$R/src/commit-writers.js" <<'JS'
export const writers = [
  'Copilot · Auto', 'Copilot · GPT-5.3 Codex',
  'Claude · Haiku', 'Claude · Sonnet',
  'Codex · GPT-6 Luna', 'Codex · GPT-6.1 Terra',
];
JS
git -C "$R" add src/commit-writers.js
before=$(git -C "$R" rev-parse HEAD)
index=$(git -C "$R" write-tree)
herdr-app check "$A/mods/stage"
herdr-app check "$A/mods/git-panel"
# Check the isolated core before opening a window. The explicit socket avoids macOS's path limit.
hc server start --json
hc server status --json
"$SHOTS/launch.sh" & app_pid=$!
for i in $(seq 1 40); do herdr-app status >/dev/null 2>&1 && break; nap 0.5; done
herdr-app status >/dev/null
h window.minimize
nap 2; draw 5
# Open the real production picker with the production list, not a separately maintained list.
menu=$(node - "$REPO/packages/git-panel/mods/git-panel/write.js" "$R" <<'JS'
const fs = require('node:fs'), vm = require('node:vm');
const [source, root] = process.argv.slice(2);
const declaration = fs.readFileSync(source, 'utf8').match(/export const WRITERS = (\[[\s\S]*?\n\]);/);
if (!declaration) throw new Error('Cannot locate WRITERS');
const writers = vm.runInNewContext(declaration[1]).map(({ id, label }) => ({ id, label }));
console.log(JSON.stringify([{ overlay: {
  mod: 'git-panel', kind: 'popup', width: 320, height: 36 + 31 * writers.length,
  at: { x: 15, y: 200 }, props: { menu: {
    root, on: null, kind: 'writer', writers, writer: writers[0].id
  } }
} }]));
JS
)
req "$menu" 5
shot copilot-commit-picker
cp "$DEMO/raw/copilot-commit-picker.png" "$OUT/copilot-commit-picker.png"
h overlay.close --id "$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1]))["stage.last"]' "$A/shared.json")"
# The normal command calls gather(), the demo Copilot CLI, clean() and the editable field.
herdr-app do git-panel.write
draw 8
[ -f "$HOME/copilot-demo.log" ] || { herdr-app status; tail -30 "$DEMO/app.log"; echo 'Demo writer was not called.' >&2; exit 1; }
shot copilot-commit-draft
[ "$(git -C "$R" rev-parse HEAD)" = "$before" ]
[ "$(git -C "$R" write-tree)" = "$index" ]
herdr-app status
cp "$DEMO/raw/copilot-commit-draft.png" "$OUT/copilot-commit-draft.png"
printf 'Saved %s/copilot-commit-{picker,draft}.png\nDemo CLI content only; HEAD and index unchanged.\n' "$OUT"

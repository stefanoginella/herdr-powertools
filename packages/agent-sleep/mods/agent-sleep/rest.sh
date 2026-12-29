# What a sleeping tab runs in place of its agent: waits for Enter, then becomes the resumed agent.
# Usage: sh rest.sh <name> <folder> <resume command...>
# sleep.mjs types this line. It keeps the conversation in the terminal's label, so nothing is lost
# when this ends early (Ctrl+C, a restart of the computer, a resume that fails).
name=$1 folder=$2
shift 2
stty sane
printf '\033[2J\033[H\033]0;%s\007' "$name"
printf '\n  Sleeping: %s\n  Resumes when you come back to this tab, or press Enter.\n' "$name"
# No terminal left to read from: end without starting anything.
read -r _ || exit 0
printf '  Resuming...\n'
cd -- "$folder" && exec "$@"

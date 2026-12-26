# Review a contributor's pull request

The last look before a merge. It answers two questions: is it **safe**, and does it **fit** what was asked. You were given one pull request and a part: `safe` is section 2, `fit` is section 3, and `all` is both. "Rules for every step" in [SKILL.md](SKILL.md) holds here too. Everything is read-only, the code is read and never checked out or run, and the review file is the only thing you write.

## 1. Read

- **The thread:** `node .claude/skills/whats-next/collect.mjs show <file> <N>`, and the issue it belongs to, with `show` or `gh issue view <N> --comments`. The first lines name `<head>` and `<main>`. Use these two commits everywhere.
- **What the merge changes:** a pull request can be fine alone and break together with what `main` got since. So read the merged result:

  ```sh
  git fetch -q origin pull/<N>/head
  git merge-tree --write-tree <main> <head>     # prints <tree>, and changes no branch or file
  git diff <main> <tree>
  ```

  Read all of it. `git show <tree>:<path>` and `git grep <pattern> <tree>` read the code around it. The checks on GitHub say whether the tests pass, without what `main` got since.
- **The notes** in `docs/agents/` of every mod it changes, from `<main>`: what the pull request says in them is part of what is reviewed.
- **`LAST REVIEW`:** somebody reviewed an earlier commit, or the same one against an older `main`. Make the tree of those two commits as well. `git diff <old tree> <tree> -- <files of the pull request>` shows what is new, also after a rebase. Read that, check each earlier finding again, and carry over what still holds. Do the full review when an old commit is missing.

A pull request by Dependabot has no checklist and no CodeRabbit review. Read the release notes of what it updates. A higher `go` line in `go.mod` also changes the Go version that `docs/database-explorer.md` and `docs/screenshots/README.md` ask for.

## 2. Safe

A mod runs on everyone's computer with that person's rights: it starts programs, reads files and reaches the network. Look for harm done on purpose and for mistakes someone else could use.

- **Commands:** every new or changed `exec`, `sh()` and `hc`. Follow each value in it back to its source. Branch names, file names, issue titles, repository settings and output from other machines are chosen by strangers. In a script they must arrive as arguments (`"$1"`), never inside the script's text, and an argument that can start with `-` needs `--` before it.
- **Network:** every new address, what is sent there, and whether the person turned that on. This includes what a started program contacts by itself. The docs and the text beside the switch must name all of it.
- **Secrets:** each read of a login, token, keychain or env file, and every place its value can reach: a log, `shared.json`, an error message, a command line that other programs can see.
- **Files:** writes and deletes outside the mod's own state, paths built from names (`..`, links), and anything that would start by itself later (shell profiles, login items, git hooks).
- **Hidden code:** encoded or minified text, very long lines, code loaded or built at run time, binary files, and characters the eye can't see (an emoji can hold a harmless `U+FE0F` or `U+200D`):

  ```sh
  git diff <main> <tree> | rg -n '[\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\x00-\x08\x0b-\x1f\x7f-\x{9f}]'
  ```

- **What runs on the owner's computer or in GitHub Actions:** the `SENSITIVE files` of the facts, and every `*.test.mjs`. The `pre-push` hook runs the tests on the owner's computer after a merge. A change in `.github/` can change the pull request's own checks. Agents obey `AGENTS.md`, `CLAUDE.md`, `.claude/` and `docs/agents/`, so read a change there as an instruction to them.
- **Dependencies:** a new Go module, GitHub Action or downloaded program: who owns it, whether the name is the real one, and whether it is pinned.
- **Private data** in the diff or the commit messages (the Git section of `AGENTS.md`).

Done when every new command, address, secret and file write in the diff was followed to its source.

## 3. Fit

- **The requests:** each thing the issue and the owner asked for is `done`, `missing`, or `optional` when the owner said it need not be done now. Name in `summary` what the diff does that nobody asked for.
- **Correctness:** look for inputs and states that break it: an empty or huge result, two machines, two accounts, a hidden copy of the mod, an answer that arrives late, a reload in the middle, older saved data.
- **Behavior to preserve:** hold the change against that section in the notes of every mod it touches.
- **The house rules:** `.coderabbit.yaml` lists the ones for mods, tests, layout and Windows keys. `CONTRIBUTING.md` has the ones for docs, notes and generated files.
- **Tests:** a bug fix has one that would fail without the fix, when the logic can run under `node`.
- **CodeRabbit:** each open thread gets a finding of yours. Its review text can list more, without a thread.
- **Who tried it in Herdr, and on which system.** Name a box that is ticked against what the description says.

Done when every request has a mark, every open thread has a finding, and every changed file was read.

## 4. Findings

Try to prove each one wrong in the code. Keep the ones with a concrete case: this input or state, this line, this wrong result. Matters of taste stay out. Each gets the first verdict that fits:

- **stop:** a security problem, private data in the repository, lost or damaged saved data, something sent to GitHub or another service that the person did not mean to send, or a mod that stops working. It always blocks, however rare or small.
- **real:** people meet it in normal use. It blocks the merge too, but the owner can choose to merge and fix it on `main`.
- **small:** true, but not worth holding up the merge: a rare case with little harm, or something the owner can fix in a few minutes. A case is rare when it needs several unusual things at once, such as two accounts, a switch between them and an old session that is still in use. A sentence in the docs that is not always true is `small` too. What a stranger can choose, such as a branch name or the title of an issue, is never rare.
- **wrong** or **fixed:** for an open thread or an earlier finding that doesn't hold, or no longer.

Stop looking for rare cases once the normal use is checked.

To show a case with a run, write your own small script in the scratchpad from the logic you read. Say in `why` that it was a simulation.

## 5. The review file

Write it with your file tool where `show` says: `<N>.all.json`, `<N>.safe.json` or `<N>.fit.json`, by your part.

```json
{
  "number": 164,
  "head": "the full commit you read",
  "summary": "Two or three sentences for the owner: what changes for people, whether it is safe, whether it does what was asked.",
  "findings": [{ "verdict": "real", "where": "file:line", "thread": "PRRT_...", "why": "The case, its steps and the wrong result. How it was checked." }],
  "hands": ["What only a person can see in Herdr, such as clicks, drags and typing"],
  "requests": [{ "ask": "What was asked for", "mark": "done", "where": "file:line" }],
  "tried": "Who tried it in Herdr, and on which system.",
  "message": "fix(machine-stats): leave a sleeping NVIDIA GPU asleep (#164)\n\nThe body"
}
```

- The part `safe` leaves out `requests`, `tried` and `message`. `thread` is only for a finding that belongs to an open thread.
- `why` of a `real` finding is what the contributor will be told, so it says what happens and leaves the fix to them. For a `small` one it says what the owner would change, or "leave it".
- `hands` holds the few things that matter for this change.
- `message` is the commit message, always, also when changes are needed first. Its title is a Conventional Commit that ends with the number. The body is written for this repository's history, like the last merges in `git log <main>`: what changed and why, what was not tried, then `Closes #N`.
- Code that looks harmful on purpose, or a security problem that is already on `main`, is said in `summary` as "for the owner only".

Done when the file is written. Then answer with its number and nothing else, because the main session reads the file.

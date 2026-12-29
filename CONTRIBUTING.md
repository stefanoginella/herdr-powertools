# Contributing to Herdr Power Tools

Thanks for helping. This page says what to send, how to set up a checkout, and what a pull request needs before it can be merged.

## What to send

- **A bug fix** can come straight as a pull request. An issue first is welcome, not required.
- **A new feature or a new mod** starts as an issue. Say what the person would see and do, and wait for an answer before you build it. A pull request for a feature nobody discussed may be declined, however good the code.
- **Only what everyone can install.** Every mod here ships to the Herdr gallery. A mod, a setting or a key for one person's setup belongs in that person's Herdr home, not in this repository.
- **Some things need a change in Herdr first.** Those issues carry the label `blocked: upstream` and link to the Herdr issue they wait on. The way to help with one is on that Herdr issue.

## Set up a checkout

Clone the repository anywhere outside the Herdr home, then copy the mods and the layout into the home and turn on the git hooks:

```sh
python3 docs/sync-mods.py
git config core.hooksPath .githooks
```

The README's [How the repository works](README.md#how-the-repository-works) explains the sync, the hooks and the separate app home you can test in. You need `rsync` for the sync, `node` for the tests, and Pillow for the gallery check.

## Make the change

- **Edit the sources under `packages/<feature>/mods/<name>/`,** never the copies in the Herdr home: the next sync replaces them. Keep `python3 docs/sync-mods.py --watch` running while you work, and Herdr reloads each mod as you save.
- **Read the mod's notes first.** Each mod has a file in [docs/agents/](docs/agents) that says what its files do, where its state lives, and what behavior must be preserved and why. [AGENTS.md](AGENTS.md) lists which notes belong to which mod.
- **Some helper files are kept the same in several mods,** because a mod can only import from its own folder. AGENTS.md lists them. Change every copy together, and check with `python3 docs/check-shared.py`.
- **What a mod shows follows the design guide,** [docs/agents/design.md](docs/agents/design.md): sizes, colors, icons, wording and keys. `python3 docs/check-ui.py` tests the part of it that a script can, for all mods or for the ones you name. When something has to stay different, add an entry with the reason to `docs/check-ui.json`. The top of the script says how.
- **Don't edit generated files by hand.** The package shortcuts come from the root `keys.json`, and the gallery previews from `docs/gallery.py`. After changing a file that ships, run `python3 docs/gallery.py`.
- **One change per pull request.** A fix and an unrelated cleanup are two pull requests.

## Test it

1. Run the mod's tests, when it has any. They sit beside the mod's code. Some run real programs: `go-to-file`'s need [ripgrep](https://github.com/BurntSushi/ripgrep).

   ```sh
   node --test packages/<feature>/mods/*/*.test.mjs
   ```

2. Sync, then let Herdr load the mod once and report errors:

   ```sh
   python3 docs/sync-mods.py
   herdr-app check ~/.config/herdr-app/mods/<name>
   herdr-app status
   ```

3. Try the change by hand in Herdr. The check loads a mod but doesn't click, drag or type in it, so nothing replaces using it.

A bug fix should come with a test when the logic can run under `node`. Before a push, the `pre-push` hook runs the tests of the packages you changed. It also checks that the Herdr home holds what the checkout does (not from a linked worktree, which leaves the home alone), that the shared helpers match, that the mods pass the design guide's check and that the gallery files are up to date.

GitHub Actions runs the tests and checks the shared helpers, the design guide and the gallery files. It can't run Herdr, so try the change by hand too.

## Update the docs

- **The feature's page** in [docs/](docs) when what the feature does changes.
- **The mod's notes** in [docs/agents/](docs/agents) when the change touches what its files do, where its state lives, or anything under "Behavior to preserve".
- **The README** only when its few lines about the feature are no longer true.
- **Not the pictures.** The screenshots in `docs/images/` are taken in a sandbox with their own scripts. If your change alters how a mod looks, say so in the pull request, and the maintainer retakes them.

## Working with AI

AI-assisted contributions are welcome. We use AI tools ourselves.

If you used AI to write or substantially change code, tests or documentation, please disclose it in your pull request. Name the tools you used and briefly explain what they helped with.

For example, “I used Codex to implement the feature and Claude Code to write regression tests.”

Routine autocomplete and spelling corrections don't need disclosure.

You're responsible for everything you submit.

- Read and understand the entire diff.
- Be ready to explain your implementation choices and respond to review feedback.
- Try the change in Herdr yourself.
- Clearly distinguish what you tested yourself from what an agent tested.

Claude Code and Codex read [AGENTS.md](AGENTS.md) automatically. Make sure your agent also reads the notes for each mod it changes.

## Open the pull request

**Open every pull request as a draft.** On GitHub, use the arrow next to **Create pull request** and choose **Create draft pull request**. The maintainer reviews it once you mark it **Ready for review**.

- **Title and commits follow [Conventional Commits](https://www.conventionalcommits.org/):** `<type>(<scope>): <description>`, where the scope is the mod or the package. Pull requests are squash-merged, so the title becomes the commit message. For example:

  ```
  fix(git-panel): keep GitHub marks inside the panel
  feat(file-editor): show relative images in Markdown previews
  ```

- **Say what you tested and where:** what you did by hand, your operating system and your Herdr version (`herdr-app --version`). Say also what you could not test, such as another operating system or a space on another machine.
- **Keep private things out.** This repository is public. No secrets or tokens, no names or email addresses, no home or project paths (`/Users/...`, `/home/...`), no machine or project names. That holds for code, notes, pictures and commit messages.
- **Say where borrowed code comes from.** Code or assets from another project need a compatible license and a mention in the pull request, so [NOTICE](NOTICE) can credit them.

## Ask for review

The checks run on drafts too. If GitHub needs approval to run checks on a pull request from a fork, keep it in draft. The maintainer can approve the run there.

- Review the whole diff. Try changes to a mod in Herdr yourself.
- Make sure the GitHub checks pass.
- Review CodeRabbit's suggestions and CodeQL's security alerts. Address each finding or explain why no change is needed.

[CodeRabbit](https://coderabbit.ai) reviews drafts using [`.coderabbit.yaml`](.coderabbit.yaml) and [AGENTS.md](AGENTS.md). Mention `@coderabbitai` in a reply to ask it a question.

If you need help, ask in a comment on the draft. Once the pull request checklist is complete, click **Ready for review**.

## License

Herdr Power Tools is under the [Apache License 2.0](LICENSE). What you contribute is under the same license.

<!--
Choose "Create draft pull request" on GitHub.
Click "Ready for review" when the checklist below is complete.

Title: <type>(<scope>): <description>, for example "fix(git-panel): keep GitHub marks inside the panel".
The title becomes the commit message. See CONTRIBUTING.md.
-->

## What and why

<!-- What changes for the person using Herdr? What problem does it solve? -->

## Scope

- Related issue or discussion, if any:
- What you agreed with the maintainer, if discussed:

### Changes to existing behavior

<!-- List every change to existing features, defaults, layouts, labels, shortcuts and settings. Write "None" if nothing changes. -->

**What changes for people who don't use the new feature?**

<!-- Write "None" if their experience stays the same. For a bug fix, describe any effects outside the affected case. -->

### Changes outside the original scope

<!--
List each additional change and link to the maintainer's explicit approval.
Write "None" if the scope stayed the same.
Send unrelated changes in separate pull requests.
-->

## Before and after

<!--
For each visual change, attach before and after screenshots to this pull request.
Use the same fictional data and window size in both screenshots.
For a new feature, also show what people see when they don't use it.
Check every screenshot for private information before uploading it.
The maintainer retakes the published screenshots in docs/images/.
Write "No visual changes" if this section doesn't apply.
-->

## AI usage

<!--
AI-assisted contributions are welcome.

If you used AI, name the tools and briefly describe what
they helped with. Otherwise, write "None".

Routine autocomplete and spelling corrections don't count.
-->

## How it was tested

<!-- What you tried by hand in Herdr, which tests you ran, and what you could not test. List the agent's checks separately, if any. -->

- Operating system:
- Herdr version (`herdr-app --version`):
- Published screenshots the maintainer should retake, if any:

## Before marking this ready for review

- [ ] This pull request has one purpose.
- [ ] I linked the maintainer's explicit approval for any changes outside the agreed scope.
- [ ] If I added a feature, I tested existing workflows without using the new feature and documented any differences.
- [ ] I have reviewed and understand all changes, including any AI-generated code.
- [ ] I tried any changes to mods or the layout in Herdr myself.
- [ ] `herdr-app check` passes for each mod I changed.
- [ ] The feature's page in `docs/` and the mod's notes in `docs/agents/` say what the mod does now.
- [ ] The diff holds nothing private: no secrets, names, email addresses, home paths, machine or project names.
- [ ] The GitHub checks pass.
- [ ] I reviewed CodeRabbit's suggestions and CodeQL's security alerts. I addressed each finding or explained why no change was needed.

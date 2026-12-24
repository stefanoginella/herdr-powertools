# Judge open items

Gives each item you were handed one **verdict**: whose turn it is, the reason, and what to propose to the owner. You judge the conversation. The code is read later, once, by the agent that reviews the finished pull request. "Rules for every step" in [SKILL.md](SKILL.md) holds here too. Everything is read-only, and the verdict files are the only thing you write.

## 1. Read

`node .claude/skills/whats-next/collect.mjs show <file> <N>` prints the facts about an item, its whole thread in order, its last verdict, and where the new one goes. Read all of it for every item, and the thread of each issue a pull request closes or mentions. For an item that is not in the file: `gh issue view <N> --comments`.

- `turn` only says who wrote or pushed last. You decide whose turn it is.
- A commit counts as the owner's only with their valid signature, because the author inside a commit can be made up.
- **`INCOMPLETE`:** read what is missing on GitHub.
- **`LAST VERDICT`:** the line names what changed since. Start from that verdict.

## 2. The state

Give each item the first state that fits:

1. **Waits on another item:** nothing can happen here before another item is merged or decided, and nobody waits for a word from the owner. When the wait is over, it is the owner's turn: propose removing `blocked: internal` and telling the person they can start.
2. **Owner's turn:** a run waits for their approval, somebody asked them for a decision or an answer, somebody disputes what they asked for, they promised something that is due now, or an issue is new. `reason` holds the question.
3. **Ready for review:** a pull request whose author did or answered everything the owner asked for, or a new one with no question to the owner. The review is the first answer to a new one.
4. **Contributor's turn:** the owner asked for something that is not done or answered yet, or the author said they would push more before anybody looks.
5. **Free to take:** an issue the owner accepted and nobody said they would build.
6. **Owner's plan:** an issue the owner said they would build.

Compare the owner's last requests with what came after, one by one: done, answered or still open. A push alone does not answer them. These don't decide the turn, and `reason` names them where they matter:

- What the owner called optional or not blocking.
- A test the author still wants to do, or a wish that the owner tries something by hand. The review lists what to try.
- An open box in the checklist.
- A finding of CodeRabbit. The script holds the serious ones for the author, and the review judges the rest.
- Conflicts, failed checks and drafts. The script reads those.

These mislead the `turn` line:

- "Done in #N" on an issue: the pull request carries the state, and the issue needs no reply.
- A question that a merged pull request has settled since.
- A comment by a third person: it is the owner's turn only when it gives them something to decide or answer.
- A message of the owner that asks for nothing: the turn stays with whoever builds.
- `blocked: upstream`: you get such an item only when somebody wrote on it after the owner. Judge that message. The `herdr-update` skill checks whether Herdr has moved.

### A run that waits for approval

A line `WAITS FOR THE OWNER'S APPROVAL` makes it the owner's turn, whatever else is open, because no check starts before. Here you do read code: the `SENSITIVE files` and every test, as [review.md](review.md) says under "Read", because that code then runs in GitHub Actions. Propose `approve` only when they are harmless. Otherwise leave it out, and say in `danger` what the code would do.

## 3. What to propose

- **A new issue:** search open and closed issues for a duplicate. Draft a first reply that asks for what the issue form wanted and is missing.
- **Labels:** issues get `bug` or `enhancement`, a `blocked:` label that fits, and `help wanted` or `good first issue` when free to take. Use the labels in `gh label list`. Pull requests here only get `blocked: upstream`.
- **A finished issue that is still open:** compare what it asked for with the merged pull requests. Propose closing it, or name the part that is left.
- **Links:** when merging a pull request would finish an issue it does not close, propose adding `Closes #N` to its description.

The main session writes the reminders and the reviews.

## 4. Drafts

The owner comments rarely and leaves contributors room to work. A comment is drafted on the owner's turn only, and only when it is **essential**: the work can't go on without it, and nobody has said it in the thread yet. These are essential:

- the answer or decision somebody asked the owner for, once the owner has made it
- a problem that blocks the merge, from a review
- the first reply to a new issue
- the news that a wait is over, for an issue labeled `blocked: internal`

Everything else stays in `reason`. A decision only the owner can make is a question there, without a draft.

One comment per item, holding everything for it. Drafts go out under the owner's name, so read two or three of their comments and write the same way, but shorter: thanks in one sentence, then each problem as a case with its steps and the result. How to fix it is the contributor's choice. State how each point was checked: "by reading the code", unless it was run.

## 5. The verdict file

Write one file for each item, with your file tool, where `show` says:

```json
{
  "number": 139,
  "state": "Owner's turn",
  "reason": "One or two sentences: what is still open, and who owes it.",
  "rests": { "131": "message", "118": "closed" },
  "actions": [{ "kind": "reply", "text": "The comment" }, { "kind": "label", "text": "Remove `blocked: internal`" }]
}
```

- The file is used for days, until somebody moves. So write dates instead of "yesterday" or "3 days ago".
- `rests`: every other item that can change this verdict. `closed` when only its merge or closing matters, such as the one it waits for. `message` when a decision is made in its thread, so that a new word there matters too. A forgotten number leaves an old verdict in use.
- `actions`: `kind` is `approve`, `reply`, `label`, `close` or `edit`, always for this item. When another item needs one, say so in `reason`. `text` is what would be sent: the comment, the label to add or remove, the new description. For `approve` it is the address of the run from the facts, and what you read.
- `danger`: only for a run that must not be approved.
- A security problem that is already on `main` goes into `reason`, never into a draft.

Done when every item you were handed has its file, with one state, everything it rests on, and the exact text of every action. Then answer with the item numbers and nothing else, because the main session reads the files.

# Agent Usage

Open **Agent Usage** from the command palette, click the widget above Spaces or press Cmd+Shift+U (Alt+Shift+U with the Windows keymap). By default, the dashboard shows how long your limits may last and which projects used tokens on this computer and connected machines.

[Setup by agent](#what-works-out-of-the-box) · [Settings](#settings) · [Forecasts](#will-it-last) · [Sidebar](#the-sidebar-widget) · [Keys](#keys) · [Data sources](#where-the-figures-come-from)

![The dashboard shows Claude and Codex weekly forecasts, a Copilot monthly forecast, 30 days of usage by project and session, and a year of activity. Models shows the logos and totals for Claude Code, Codex, GitHub Copilot CLI, Mistral Vibe, OpenCode and Antigravity CLI.](images/usage-whole.webp)

*The Usage dialog. Every project, session and figure in the picture is made up.*

## What works out of the box

Install Node.js 18 or later on each machine you want to read. Open the dashboard and press `r` to refresh. **Session tracking works without a quota reading.** A provider can report tokens and costs without telling you how much of your subscription is left.

On Windows, if you selected a WSL distribution for **This computer**, install Node.js inside that distribution. The dashboard, sidebar and Simple mode read usage there. The distribution needs access to the Windows folder where Herdr installed Agent Usage.

| App | Session usage | Where limits come from |
|---|---|---|
| Claude Code | Transcripts and reported costs | [Statusline cache](#set-up-claude-code) for weekly and five-hour limits. An optional [online check](#online-quota-checks) adds the Fable week. |
| Codex | Session files and estimated costs | Account limits from sessions, saved personal and work accounts in the VS Code Codex Accounts Manager, or an optional [online check](#online-quota-checks) with Codex CLI. |
| GitHub Copilot CLI | Session files and credits or premium requests | Cached monthly quota or Free balances. An [online check](#online-quota-checks) is optional. |
| Mistral Vibe | Local sessions and token counts, without prices | Monthly allowance and a weekly limit when available, from an optional [online check](#online-quota-checks). |
| Antigravity CLI | Local planner replies, without prices | Weekly and five-hour limits require an [online check](#online-quota-checks). |
| OpenCode | Database records and reported costs ([SQLite required](#where-the-figures-come-from)) | No built-in quota source. |
| Pi | No session import | The [optional extension](#set-up-pi) saves Claude or Codex limits included in replies. |
| omp | No session import | Claude and Codex limits [omp records itself](#omp), for every account it is signed in to. Nothing to install. |

Using another app? It can [write a local quota file](#add-a-local-quota-source) without a separate monitoring service. Agent Usage reads these files on this computer only.

## Settings

To stop Agent Usage checks in every layout, turn off **Agent Usage** in **[Power Tools Settings](powertools-settings.md) → Features**. The widget disappears and the dashboard closes. Shortcuts and the command palette cannot restart collection. This includes local quota files, online checks and remote scans. A command already running can finish. Your history and preferences stay saved. Helpers you configured separately in Claude Code or Pi still run there.

Click **Settings…** in Agent Usage or open [Power Tools Settings](powertools-settings.md) → **Agent Usage** from the command palette. If Power Tools Settings is missing or too old to name accounts, use **Settings…** in Agent Usage. It opens the same four tabs in a standalone dialog.

**Upgrading?** Update both packages if you have both installed. Your agent switches, devcontainer preference, model rules, custom prices and history carry over. Keep a working Claude statusline. Agent Usage includes local Mistral Vibe and Antigravity sessions by default when present. Claude, Codex, Copilot, Mistral Vibe and Antigravity online checks stay off unless you enable them separately. An older Copilot link without a recorded cache and machine needs [confirmation](#online-quota-checks) before the readings combine.

| Tab | What you can change |
|---|---|
| **Subscriptions** | Show or hide limits, link accounts, set up Claude Code and Pi, or allow online quota checks. |
| **Collection** | Turn on [Simple mode](#simple-mode). Choose which agents to read and whether to look for sessions in devcontainers. |
| **Models** | Change model classifications and set prices for third-party models. |
| **[Forecast](#forecast)** | Set active hours, breaks and days off for all agents. |

### Subscriptions

![Power Tools Settings showing the Claude, Codex, Copilot, Mistral Vibe and Antigravity CLI limits with online checks off, and the omp section below](images/providers.webp)

- **Show** controls the sidebar and both views of Agent Usage. Hidden readings still update. If you hide every available limit, **Manage subscriptions…** takes you back here. In the full dashboard, usage totals stay visible.
- **Check online** allows an enabled CLI to contact its provider [here and on connected machines](#online-quota-checks). Hiding a limit leaves this permission unchanged. The **Check online** switch in the **omp** section is different: with it on, [omp contacts every service it has a login for](#omp), from this computer only.
- **Additional sources** lists quota files and readings from Codex CLI and Copilot CLI found by the dashboard or sidebar, grouped by agent. If a source is missing, press `r` in Agent Usage. For Pi, send a message first. Some replies contain no limits.
- **Personal and work Codex accounts.** If the VS Code Codex Accounts Manager stores a personal account and a work account, Agent Usage reads each account’s last quota summary from that local index. For an account you’re signed out of, a newer reading from Codex’s own replies on this computer takes its place after the next full refresh. Quota readings never include the saved sign-in. The signed-in Codex account is on the **Codex** row when that row’s reading names it, or when there is no reading yet. When the reading names no account or another one, the signed-in account has a row of its own. Another saved account has a row of its own once Codex Accounts Manager has a quota reading for it, so the two stay separate. Without a reading it has no row and can’t be switched to here. **Use this account** on that row makes it the Codex login on this computer. While Codex is changing accounts, here or in a tab, it asks you to wait. Restart Codex sessions that were already open, or [reopen one from its tab](#codex-accounts-in-the-tab-bar). Each Codex row shows that account’s email. The dashboard’s **Hide names** also hides those addresses. To keep names visible and hide just the addresses, open **Settings → Subscriptions** and turn off **Emails** on the Codex row. This also hides addresses in Settings and the tab menus. **Additional sources → Codex** lists the same accounts by email. With several Codex accounts, **Signed in** marks the local login. **Primary** selects the default chart without changing your login. **Hide in sidebar** keeps the account on the dashboard. With one account, the dashboard shows only **Use this account** for a saved login you can switch to or **Show in sidebar** to restore a hidden row. Settings keeps the account options. The primary account and sidebar visibility stay the same when you switch logins. When a Codex account’s five-hour window ends, its five-hour row stays at 0% and says when it reset, and the sidebar shows **0% 5h**, or below 220 px says so in the row’s tooltip: the next window starts with that account’s next reply. If the account has another short limit that is running, such as one hour, the sidebar shows that one instead. An account whose limits have all reset shows **Awaiting reading** until Codex Accounts Manager reads it again, and you can still switch to it. Until you choose one, the **Codex** row is primary, and opening Agent Usage selects its weekly chart when it has a reading. If the signed-in account has a row of its own, choose **Set primary** there to use that one instead.

#### Same account, one row

A subscription can be read by several apps: Claude Code and omp both report your Claude limits, and Codex, Codex CLI and omp your ChatGPT ones. When a reading names its account, Agent Usage merges it into the row that reads the same account, so each subscription shows once whichever app used it. No link is needed.

- **What names an account.** The [Claude statusline helper](#set-up-claude-code) and the Codex reader (from Codex CLI’s sign-in), the [Codex online check](#online-quota-checks), [omp](#omp) and any [quota file](#add-a-local-quota-source) with an `acct` field. Agent Usage keeps a one-way digest of the account ID. The digest never includes the ID, an email or a name. Additional sources can show the email stored by the VS Code Codex Accounts Manager so a personal account and a work account stay distinguishable.
- **Where it joins.** The built-in Claude or Codex row of the same account first. A row is also known by the readings you [linked](#link-two-readings) into it. A built-in row with nothing of its own (Codex used only through Codex CLI or omp, with no session files) takes the account when all of that provider’s readings name the same one, so it still shows as **Codex**. Otherwise readings of one account form one row of their own.
- **What stays apart.** Different accounts, readings that name no account (Pi, an older statusline helper), two Claude plans on one email and hidden sources. A source of a hidden subscription's account stays on its own too. A merged source works exactly like a linked one: the chart, forecast and history are the same.
- **Claude quota files.** A reading with only `acct` joins the one known plan for that account. If two plans are known, it joins neither automatically. A file can include `plan` to identify the right one.
- **Your word wins.** A link you made stays as it is. **Keep separate** beside a merged source shows it on its own, and **Merge automatically** undoes that.
- **Switching Claude Code between accounts.** The built-in Claude row switches accounts when the helper detects a new reply. In a new session this can take two replies. If you close Claude Code, change accounts and resume the same session, the time Claude Code reports for API calls can start over. The row can then stay on the old account until that time passes its previous value. To update it sooner, start a new session and wait for two replies. Another app’s reading, omp’s included, of each account moves in or out of the row with it.
- **Your other Claude accounts keep their place.** Each account has its own reading, chart and past weeks, and picks them up again when you switch back. While one of its limits still runs, an account you’re not on now shows as a source of its own, **Claude · Code** with the start of its digest, at the time of its last reading. After its last limit resets, the next refresh removes that source and keeps its history. You can hide it under **Additional sources**. Two Claude Code profiles signed in to different accounts at once both show: the one that replied last is the built-in **Claude** row, so the two can trade places. Up to eight accounts are kept. This needs the [bundled statusline helper](#set-up-claude-code), and works for Claude Code on this computer.
- **Two Claude plans on one email.** A Team seat and a personal plan can have the same email and the same account ID. Agent Usage tells them apart by their organization, so each counts as an account of its own: its own reading, chart and past weeks. omp’s reading joins the Claude row only when it is of the plan Claude Code uses. After an update, the first plan the helper identifies from a new reply inherits the account’s saved limits and history. In a session the helper has never seen, it can take a second reply to identify the plan.
- **Name your accounts.** Choose **Name…** beside a row in **Subscriptions** and enter a name of up to 24 characters, such as **Work**. The sidebar, the dashboard and Settings then show **Claude · Work** instead of a code. Two rows of one account also say which app each is from. A row that you linked across two accounts shows no name, for instance after you sign in to another account: **Unlink** gives each account its own row and name. The name belongs to the account, so it stays when you switch away and back, and two plans on one email can have a name each. **Name…** appears only when the reading names its account, and not while [names are hidden](hide-names.md): your names are then replaced like other names. The name is saved on this computer, under the digest. **Rename…** and **Remove name** change it. For an account you’re signed out of, that works again once it has a row.
- **Switching Codex between accounts.** **Use this account** switches the local Codex login to another saved personal or work account. If the current sign-in is saved nowhere else, Agent Usage first keeps it in `~/.codex`: as `auth.saved-….json` for an account, used when you switch back, or `auth.backup-….json` for an API key. These files hold the sign-in itself: delete them when you no longer need them. You can switch only to an account that Codex Accounts Manager lists, with a sign-in saved there or in such a file. Without one nothing changes, and a message asks you to switch to the account once in Codex Accounts Manager. For any other, add it there or sign in with Codex itself. If you set Codex to keep its login in the system’s keychain or credential store, or gave it another folder with `CODEX_HOME`, **Use this account** changes nothing and says so. Sign in with Codex itself instead. Open tabs keep their original login. The Codex row follows the current sign-in. Agent Usage keeps separate histories and records up to 64 switches and chat reopens on this computer. A change made outside Power Tools between two checks can go unnoticed. If the sign-in or account list changes during a switch, check the current login before trying again.

#### Codex accounts in the tab bar

With the Hide Names package too, whose tab bar the Power Tools layout uses, a Codex tab can run on another saved account than the next one:

- **A new tab.** The **+** menu lists the saved accounts under **Codex** when one of them isn’t the signed-in one. Choose one to start Codex on it. While another tab changes accounts, they are dimmed.
- **An open chat.** Right-click a Codex tab and choose an account under **Reopen this chat with account**. Save any unsent text first. Choose **Reopen chat** to confirm. **Cancel** leaves the tab and login alone. Codex closes and continues the same chat in the same tab. A chat without a message has nothing to continue, so a new one starts. The same happens when Codex leaves no chat ID as it closes, and the notification says so. If Herdr can’t tell the open chat from an older one, the account is changed and Codex is closed, but no chat starts: the notification asks you to run `codex resume` in the tab and pick it. While Codex works or asks a question, wait until it finishes. A chat stopped by a usage limit can be reopened. **(current)** marks the account the tab runs on.

Both make that account the Codex login on this computer, as **Use this account** does, with the same limits. Tabs already open keep the account they started with. Codex renews its sign-in after some days and can then refuse in a tab whose account is no longer the signed-in one: reopen the chat with its account. A full refresh uses the account at the start of the session or its last confirmed reopen. An older chat’s readings can wait for that refresh. For a profile, a different credential store or unsupported startup options, reopen the chat yourself in Codex.

An account you hide in the settings, on the dashboard or only in the sidebar is left out of both menus, also when you hid the row you linked it into. The built-in **Codex** row is the exception: an account linked into it stays in the menus while only that row is hidden. The right-click menu of a tab that runs on a hidden account still shows it.

**Copy session ID**, in the right-click menu of a Claude Code, Codex, Grok or Antigravity tab, copies one line to paste into another agent: the session’s ID, how to open it (a `codex://threads/…` link, or the command that resumes it) and, when its file is found, the path of its transcript. The link and the path work on this computer only. For a Codex tab it needs Node.js 22.13 or later (23.4 or later of version 23), which can read Codex’s own records; with an older one the menu says **Not found**.

These menus need Node.js 18 or later, and are for tabs on this computer. Another machine’s tabs, and Herdr running its terminals in WSL, keep Herdr’s own menus.

#### Link two readings

1. Verify that both apps use the same subscription. Leave them **Unlinked** if you’re unsure.
2. Choose **Link…** beside the additional source. The confirmation page lists eligible destinations. A file can link to another independent file for the same provider, or to the built-in Claude or Codex reading for that provider.
3. Choose **Same account** beside the destination. For a hidden destination, **Same account · link and show** also makes the combined reading visible. **Back to subscriptions** cancels the change.

The destination lists its sources. Its **Show** switch controls the combined reading. If a file’s old destination is unavailable, you can choose that file as a destination for another reading. Confirmation removes the unavailable link so it won’t return later. **Unlink** restores separate visibility settings and also works when a source is unavailable.

For example, Claude Code reports 38% and Pi reports 42% a minute later. Once linked, the dashboard shows 42%. It chooses the newest live reading independently for each window. If only Claude Code reported a five-hour limit, that reading stays. When a reading expires, another live reading for the same window takes its place. Codex limits of other lengths, such as a day, stay visible alongside a five-hour limit.

A reading linked to the built-in Claude, Codex or Copilot row adds to that row. It doesn’t replace it:

- **The chart keeps its history.** The linked reading becomes one more point on the built-in line, and the percentage, ruler and forecast follow it. Project shares, **Burning now** and “1% ≈” stay.
- **Use from other apps shows under your projects.** The chart shares each rise among the projects active here at the time, and draws a rise with nothing running here as “other”. The ruler splits the whole percentage by each project’s share of the window’s use: its cost for Claude and Codex (its tokens when no cost is known), and what its calls were charged for Copilot. The built-in reading already works this way.
- **A lower reading isn’t believed at once.** The built-in reading is compared with the newest linked reading of the same weekly or monthly window. A reading less than 3 points under the other is noise, and the higher one stays. A newer reading 3 points or more under the older one is held until it is at least 10 minutes newer. Then it counts as a reset of the limit, and the chart falls there.
- **Another window starts fresh.** A linked reading whose reset is more than 3 hours from the built-in one belongs to another window. When it is the newest live reading, the chart starts that window from it, with the projects that ran since its start. Otherwise the built-in reading stays alone.

A reading that isn’t linked to a built-in row has no project shares or **Burning now**, because none of its sessions are on record. The project list below still counts the sessions Agent Usage can read.

### Set up Claude Code

**If Claude limits already appear, keep your current setup.** Claude Code session history works without a statusline. The offline quota reader needs a compatible cache. You can use the included helper without writing a script.

Open **Subscriptions → Set up Claude**. The dashboard also offers **Set up Claude…** when it detects Claude Code projects without a reading. Check the settings file shown, normally `~/.claude/settings.json`, for an existing `statusLine` entry before choosing a path below.

- **No statusline yet?** Choose **Copy JSON**. Merge just the `statusLine` entry into your settings, keeping your other entries. Leave the helper at the installed path shown. It displays the weekly percentage, or the five-hour percentage when only that window is available.
- **Already have a custom display?** If it writes the [compatible cache](#limits-from-a-statusline-of-your-own), leave it in place. Otherwise save your existing command and choose **Custom statusline → Copy example**. Replace `node /path/to/previous.mjs` with your executable and arguments. Keep the helper path and the ` -- ` separator in the copied command, then update the existing `statusLine` entry.

For example, a command that keeps a display script in a folder with spaces could look like this.

```sh
node "/path/to/agent-usage/claude-statusline.mjs" -- node "/path/to/My Scripts/status.mjs"
```

When wrapping a command, the helper saves the quota fields and passes the original input to your command. Your command controls the display. For pipes, redirects or shell functions, put the original command in its own script and pass that script’s interpreter and path after `--`. On Windows, pass a native executable or `node` followed by the script path. The wrapper cannot start `.cmd` or `.bat` launchers directly. Agent Usage never edits your Claude settings. To undo the change, restore your previous `statusLine` entry or remove the entry you added.

**Verify either setup.** Restart Claude Code, send a message, then press `r` in Agent Usage. The helper writes `~/.claude/statusline/.usage-cache.json` only when [Claude Code’s statusline input](https://code.claude.com/docs/en/statusline) supplies a valid limit. If neither window is present, it leaves the previous cache alone.

The helper also records a digest of the signed-in account, and one of the account with its organization, read from `~/.claude.json` (or `.claude.json` in `CLAUDE_CONFIG_DIR`) only when that file changed. Other apps’ readings of the same account then [join the Claude row](#same-account-one-row) by themselves. After updating Agent Usage, the digest appears with Claude Code’s next reply.

![Custom statusline instructions and cache format in Power Tools Settings](images/claude-statusline.webp)

### Set up Pi

For Pi running on this computer, open **Subscriptions → Set up Pi**. The first path is the file included with Agent Usage. The second is where Pi looks for the copy. The paths in this picture belong to the demo. Use the ones shown on your computer.

![Pi setup showing the source file, destination and reload command](images/pi-setup.webp)

1. Locate the file shown under **Copy this file**. With the default Herdr home, it’s `~/.config/herdr-app/mods/agent-usage/pi-quotas.js`.
2. Copy the file to `~/.pi/agent/extensions/pi-quotas.js`. Create the folder if needed. **Copy source path** and **Copy destination path** put the addresses on the clipboard. You still need to copy the file. With Hide Names on, the screen conceals private folders and the buttons copy the complete paths.
3. **Multiple profiles only.** Set the environment variable `PI_HERDR_ACCOUNT` before launching Pi. Give each profile its own label, such as `work` or `personal`. In a shell like Bash or Zsh, `PI_HERDR_ACCOUNT=work pi` sets it for that launch. Use 1–24 lowercase letters, digits or dashes, beginning with a letter or digit. An invalid label stops the extension from saving. Two profiles with the same label, including no label, overwrite each other’s readings and share links for the same provider and source.
4. Restart Pi if you set a label. Otherwise run `/reload` in Pi. Send a message. Open Agent Usage, press `r`, then check **Subscriptions → Additional sources**. A separate row appears when a reply supplies a supported Claude or Codex limit. After updating the helper, copy the new file and reload Pi again.

**Where to check.** The extension writes to `~/.local/state/herdr-usage/quotas/`. A profile labeled `work` can produce `pi-claude-work.json`, `pi-bridge-claude-work.json` or `pi-codex-work.json`. Direct Claude and Claude Bridge stay separate even with the same label. If no file appears, check the label and whether the reply contained limits.

**Using ChatGPT through Pi?** The extension accepts both `openai` and `openai-codex`. Some replies contain no quota headers or events. If the Codex windows are missing or look old, sign in to Codex CLI with the same ChatGPT subscription, then turn on **Subscriptions → Codex → Check online**. Press `r` in Agent Usage and look for **Codex CLI** under **Additional sources**. You can [link it](#link-two-readings) to Codex after confirming the accounts match. The [online check](#online-quota-checks) works without a Codex conversation or a Pi extension.

The extension only observes quota fields already present in responses. It makes no requests, saves no credentials and needs no Claude Code statusline. Availability depends on the provider and transport. A normal API key may supply no subscription reading. This integration does not import Pi sessions, tokens or costs.

### omp

[omp](https://github.com/can1357/oh-my-pi) keeps its own record of each signed-in account’s limits. Agent Usage asks the installed `omp` for it on this computer: no extension, no sign-in of its own. Each Claude or ChatGPT account omp uses becomes a source under **Additional sources**, named **Claude · Omp** or **Codex · Omp**, and [joins the row of the same account](#same-account-one-row).

- **Recorded limits** are on by default. They read the hourly snapshots omp already keeps (`omp usage --history`), so a reading can be up to an hour old. omp contacts no service for this. The exception is an omp that uses its own login server (an auth broker): it reads the snapshots from that server. The snapshots also give the week’s chart its history from the window’s start, not just from the first reading.
- **Online limits** are off by default. They ask omp for fresh limits (`omp usage`). omp then contacts every service it has a login for, not only Anthropic and OpenAI. Examples are GitHub Copilot and Cursor. For some services it also uses an API key from its environment. omp has no option to contact fewer services. Each online check also loads your omp extensions, because they can add services. Agent Usage uses only the Claude and ChatGPT limits from the answer. If the online check fails, or omp is signed in to an account without a usable limit, the recorded limits are used. The widget asks online only while Herdr is active.
- Recorded and online limits are each read at most once every five minutes, with a 15-second limit per run of omp. Turn either switch off in **Subscriptions → omp**. With **Recorded limits** off, omp’s sources go at the next refresh. After you sign an account out of omp, its source goes at the next successful online run. With recorded limits only it can stay for up to eight days, because omp’s record still names the account. You can hide it with **Show** until then. Connected machines are not asked.
- **Two Claude plans on one email.** A Team seat and a personal plan can have the same email and the same account ID. omp tells them apart by their organization. When both are signed in to omp, each is a source of its own, with its own history. Their names end in different codes, such as **Claude · Omp · 1a2b3c4d5e6f**. The one Claude Code uses [joins the Claude row](#same-account-one-row) by itself, and the other stays a row of its own. This needs the [bundled statusline helper](#set-up-claude-code). Without it neither joins: compare the percentages and reset times, then [link](#link-two-readings) the one that matches.
- **One plan in omp, the other in Claude Code.** They show as two rows. An omp sign-in from before omp recorded organizations is the exception: it still joins the Claude row. Sign in to omp again, or choose **Keep separate** beside the omp source.

omp loads Pi extensions too. With the [Pi extension](#set-up-pi) installed for omp, its readings show as a separate **Pi** source that names no account. You don’t need both.

### Online quota checks

**Online checks are off by default.** To allow a provider check, enable the agent in **Collection** and turn on its **Check online** switch in **Subscriptions**. This can trigger a check immediately. No extra quota utility is required. Each command uses the installed CLI and its current sign-in on the machine where it runs.

| What triggers a check | Where it runs |
|---|---|
| Open the full dashboard, press `r` there or let it refresh | This computer and connected machines |
| Refresh the widget or compact dialog, or let them poll every five minutes while Herdr is active | This computer only |
| Open Power Tools Settings | No check. Settings displays the latest results. |

A slow online check can interrupt a sign-in renewal. On macOS and Linux, Agent Usage asks Claude Code to exit after 15 seconds and Vibe after 22 seconds with browser sign-in. It allows three more seconds for each to finish. On Windows, the same final limits apply without an early exit request.

The switch shows permission. The text below the provider shows the outcome for each machine. A check with no completion report changes to **Check interrupted** after 2½ minutes. This includes a remote check left unfinished when the local scan fails, or when its machine doesn’t answer the dashboard within 120 seconds. If a check fails, you may still see an older reading and the time of the last success. Check that the CLI is installed and signed in on the named machine, then press `r` on the dashboard to retry.

Turn off **Check online** to prevent new checks. A running command may finish. Turning off the agent in **Collection** pauses checks and keeps the permission for later.

On Windows the optional online checks use Windows PowerShell to keep each command and its child processes together. If the system prevents that setup, Agent Usage skips the command. Local usage collection still works.

**Claude.** If Settings asks for an update, update Agent Usage to enable online checks. Your statusline still works offline. Turn on **Subscriptions → Claude → Check online** and press `r` in Agent Usage. Claude Code checks usage without sending a prompt. When it reports a separate weekly limit for Fable, **Fable** appears with the Claude icon in the sidebar, dashboard and Simple mode. Each machine has its own Fable reading and **Show** switch. You can hide Claude and keep Fable visible.

Your statusline and linked readings keep supplying the Claude row. If neither is available, the local CLI can supply the account-wide week. Turning off online checks hides Fable and that fallback. The check requires a signed-in Claude Code version that supports the `get_usage` control request.

This request is experimental. Anthropic may change or remove it, and the check then stops returning readings. We found no official statement from Anthropic about using it this way.

Each check starts Claude Code for a moment. As in any session, it can then send its own [usage metrics and error reports](https://code.claude.com/docs/en/data-usage#telemetry-services) to Anthropic and to services that Anthropic uses. That page names the variables that turn them off. On macOS, a variable set only in your shell profile doesn’t reach a Herdr opened from the Dock or Finder.

**Codex.** Each machine uses its own Codex CLI sign-in to ask for five-hour and weekly account limits through [Codex app-server](https://developers.openai.com/codex/app-server/). This requires a ChatGPT login. The check starts no conversation and reads no credentials. Apart from the check, Agent Usage reads the account ID from Codex CLI’s sign-in file, also in dev containers, and saves only a digest of it. That file holds your tokens too: nothing else from it is saved, shown, logged or sent, except when you switch accounts: a sign-in saved nowhere else is then kept whole in a file beside it, as [Switching Codex between accounts](#same-account-one-row) says. It keeps the latest readings separate from session history and Pi files.

- Each machine appears as a separate **Codex CLI** source. Remote rows include the machine name. Link a source to the built-in Codex row or an independent Codex file only if both use the same subscription.
- A link is specific to the machine and a digest of the account ID. A different ID requires a new confirmation. If the CLI supplies no ID, the reading stays separate. You can hide an old session reading with **Show**.
- With an account ID, the reading also [joins the Codex row](#same-account-one-row) of the same account without a link. The Codex row knows its account from Codex CLI’s sign-in (`~/.codex/auth.json`), checked by the sidebar about once a minute and at each full refresh. When you sign in to another account, the Codex row leaves out every reading from before the switch and goes on with that account’s own saved history. It has no reading of the new account until that account’s first reply. A full refresh assigns replies from older tabs to their own accounts when the sign-in history is available. A dev container has its own sign-in, which each full refresh reads, also after the container has stopped. Its readings count toward the Codex row and its saved history when it is signed in to the same account as the host. Otherwise, or when it has no account, a container’s reading only shows in the Codex row while it is the newest. What a container used since the last full refresh is lost if you delete it before the next one. Container readings saved before Agent Usage knew your account stay in the history.
- A failed check leaves the previous reading at its original age. A partial reply for the same account updates only the window it contains. Signing out clears that machine’s online reading on the next check. Disabling checks hides CLI readings and leaves session and Pi readings available.

**Copilot.** The built-in row identifies the machine with the newest cache or session reading. The online check asks Copilot CLI for its account quota without starting a chat. Each machine’s **Copilot CLI** reading starts separately because the reply has no verified account ID.

- Confirm a [link](#link-two-readings) only after checking both accounts. A link pairs one machine’s CLI with one cache entry on the machine shown. A session reading alone can’t be linked.
- If the selected cache entry or machine changes, the CLI reading stays separate. Choose **Review link…** to confirm the new source. **Unlink before changing the CLI login** on the same machine. Agent Usage cannot detect that change from the CLI response.
- Chat, Completions and premium requests update independently. After linking, a premium update keeps each cached Free balance visible until it resets or a newer balance arrives. Each balance shows its own age. The [offline cache](#copilot-quota-and-charges) still works if a check fails or you switch it off.

**Mistral Vibe.** Turn on **Check online** to see your monthly allowance and any weekly limit with a reset date. The dashboard and Simple mode show each percentage, forecast and reset separately. The project chart covers the month. The sidebar shows the more urgent limit. For example, it shows 100% when you have used the whole week and only 30% of the month.

Agent Usage asks `vibe-app-server` through a temporary session. It tries `MISTRAL_API_KEY` first. If the key is missing or provides no allowance, Vibe can use your saved browser sign-in. It sends no prompt and keeps only the percentages, reset times and time of the reading. The dashboard uses the newest reading across machines and picks up newer checks from the sidebar between scans. Turning off checks hides both limits and keeps local token counts available.

If Vibe is signed out on this computer and the key gives no allowance, the sidebar and **Subscriptions** show a **Log in** button instead. It opens a local space that runs `vibe --setup`. From **Subscriptions**, it closes Settings and the Agent Usage dialog that opened it so you can see the sign-in space. The allowance appears within about a minute of signing in. When Vibe is done, a shell stays open in that space, and you can close it. An API plan billed by use has no monthly allowance to show. A failed connection doesn’t show the button.

**Antigravity.** Agent Usage runs `agy usage --json` and shows a separate limit and forecast for each model group. Agy Gemini comes first, then Agy Claude/GPT, then other groups by name. Each group uses its own latest live weekly and five-hour readings across machines. Groups at 0% in both windows still save history but stay hidden. If all groups are at 0%, you see Gemini or the first available group. One Agy switch controls all groups. Switching off online checks hides the built-in limits. Transcript collection works offline.

**Burning now** shows one project list for all Agy groups. Agy transcripts give token counts but do not say which limit each reply used. The list shows tokens for the last hour and leaves out the hourly percentage.

**Using different accounts across machines?** The built-in readers still choose readings across machines by agent. That selection cannot verify that every machine uses the same account. Explicit links apply to additional sources.

### Add a local quota source

An app can write a small JSON file in `~/.local/state/herdr-usage/quotas/` on this computer. Use one file per source, provider and account. Write a temporary file and rename it over the previous one after each reply. The following example illustrates the format. Replace the sample times with the observation time and actual reset times before testing it.

```json
{
  "v": 1,
  "provider": "example",
  "source": "client",
  "account": "work",
  "at": 1800000000000,
  "week": { "pct": 42, "resets": 1800259200000 },
  "fiveHour": { "pct": 11, "resets": 1800007200000 }
}
```

For Claude, use a distinct `account` label for each plan so their histories stay separate. To [match a specific plan](#same-account-one-row), set the optional `plan` field to the lowercase hex SHA-256 of `agent-usage-account:claude:<account ID>|org:<organization ID>`. Trim the organization ID and convert it to lowercase before hashing.

- Use Unix milliseconds for `at` and `resets`. The observation time cannot be in the future. Each reset must be later than `at` and within the window’s length plus five minutes.
- Supply `week`, `fiveHour` or both. Use the percentage **used** for `pct`, a number from 0 to 100. Zero is valid. Omit a missing window. An expired window waits for a new reading.
- Use 1–24 lowercase letters, digits or dashes for each identifier. Start `provider` and `source` with a letter. The optional `account` can also start with a digit. Use distinct, non-sensitive labels. Leave out credentials, access tokens and raw headers.
- Use a regular, non-hidden `.json` file of at most 8 KiB. Agent Usage checks up to 256 directory entries and reads up to 32 files. It ignores symbolic links. For matching provider, source and account labels, the newest valid observation wins.
- **Optional `acct`:** a one-way digest naming the account, so the reading [merges with the same account](#same-account-one-row). Use the lowercase hex SHA-256 of `agent-usage-account:<provider>:<account ID>`, 64 characters, with `claude` or `codex` as the provider and the ID the provider gives the account. Never write the ID itself. Any other value is ignored and the reading kept. When a file’s `acct` changes, its history starts over.
- **Optional `week.trail`:** earlier readings of the same weekly window, as `[time, pct]` pairs in Unix milliseconds, oldest first, at most 200, none later than `at` or earlier than the window’s start (its reset less seven days, five minutes’ leeway). Agent Usage adds them to that source’s history by the same rules as its other readings, so the chart starts where the window did. An invalid trail is ignored and the reading kept.

Press `r` on the dashboard and look in **Subscriptions → Additional sources**. Removing the file removes that reading on the next successful refresh. Saved links can be removed with **Unlink**.

### Collection

#### Simple mode

Turn on **Agent Usage → Collection → Simple mode** if you only need quotas and forecasts. The sidebar still shows the most urgent limit for each subscription. Click it or use the usual shortcut to see **all** current windows, including weekly and five-hour limits for the same account. Each bar shows the percentage used and the short vertical mark shows an even pace. Below it you’ll see the projection or expected run-out time and when the limit resets.

![Compact Agent Usage dialog with weekly, monthly and five-hour limits](images/usage-simple.webp)

Simple mode uses the [widget’s local checks](#the-sidebar-widget). Codex still reads the end of the latest session for rate limits. Optional online checks run on this computer only. Without a widget in your layout, checks run while the compact dialog is open. Remote readings can age out.

Agent Usage skips full session, project, cost and devcontainer scans on all machines. A command already running can finish. Saved history, prices and preferences stay in place. Switching modes closes the current usage view and leaves Settings open. Turn Simple mode off and reopen Agent Usage to resume the dashboard and its scans.

#### Agents and devcontainers

Under **Agents**, choose which apps Agent Usage reads on this computer and connected machines. All six agents are on by default. Turning off an agent skips its files and online checks and preserves its history. Imported subscriptions still work. The dashboard refreshes immediately. The sidebar also checks again when you change an agent with a quota.

**Collect devcontainer usage** is on by default for Claude Code and Codex. If you only run agents on the host, turn it off to skip Docker on every machine at the next refresh. Turning it back on restores saved container usage. A Docker warning’s **Open settings…** link takes you straight to this switch.

### Models

The **Other models** list includes third-party models found through Claude Code or Codex, plus models with rules or prices. **Show all** includes the rest. Leave a model on **Auto** to use [automatic classification](#how-automatic-model-classification-works), or choose **Other**, **Claude** or **Codex** to correct its classification. Mistral Vibe, OpenCode and Antigravity stay in their own groups. Copilot calls on your own key count as Other without a custom price.

Choose **Set price…** beside an unpriced third-party model on the dashboard, or **Price…** in **Models**. Enter input and output prices in USD per million tokens. If you leave cached input blank, it uses the input price. Press Enter or **Save**. Switching to another price keeps your unfinished entries under **Resume draft** until you close Settings. **Cancel** discards the current draft. Estimates are marked ≈. A saved price applies only while a model counts as Other.

**Patterns** apply a choice, a price or both to multiple names. Use `*` for any characters, as in `qwen*`. Choose **Other**, **Claude or Codex** or **Price…**. Matching ignores case. An exact name wins over a pattern, then the pattern with the most non-wildcard characters wins. The X removes a pattern and its price. Changes refresh the open dashboard.

### Forecast

One weekly schedule applies to all agents in the dashboard, sidebar and Simple mode. The default is **08:00 to midnight every day**, in your local time.

![Forecast settings with a weekday lunch break, a shorter Saturday and Sunday off](images/usage-forecast.webp)

1. Choose **Edit…** beside a day. Enter start and end times in 24-hour format. Use `24:00` for the end of the day.
2. Choose **Add period** for each stretch after a break. For example, enter `09:00–12:30` and `13:30–18:00` for a one-hour lunch. Split overnight shifts at midnight across two days.
3. Remove every period for a day off. Keep at least one active period in the week.
4. Under **Also apply to**, select any other days that should use the same hours. **Save** replaces the hours for those days too. **Restore defaults…** asks first, then resets the whole week.

Saving recalculates the current weekly and monthly forecasts, including the time already elapsed. When the clocks change, skipped minutes add no time and repeated minutes count each time they fall within your hours. Shaded areas on the charts mark breaks. The forecast pauses during breaks, but actual usage still counts. If your agents often work through lunch or overnight, include those hours for a better estimate. Five-hour limits, recent surges and terminal statuslines are independent of this schedule.

## Will it last

**Forecasts** sit beside the percentage used. The vertical line marks even pace. The striped area shows how much more you’re likely to use by reset. A red end mark means you may run out early. The header then gives the estimated time, rounded to the same half hour as the chart and sidebar.

Under a weekly or monthly bar, “Using” shows your average per active day. “Up to” or “Slow to” shows how much you can use per active day until reset. “Tight” means you’re projected to use at least 85% without running out early. If you may run out early, the note says how long you’d have to wait for the reset. If the last hour’s rate would use up your limit within eight hours and before reset, the note shows that rate and its own estimate of when you’d run out.

**Why can I be over pace but still have enough left?** The pace line shows how much you’d have used by now if you spread usage evenly. The projection counts at least one average active day. The amount you can use per active day spreads the remaining quota over the scheduled hours left, including the rest of today. An average active day is your scheduled hours per week divided by the number of days with active hours. With the default schedule, early on day one, 8% used projects to 56% for the week even if you’ve already passed the pace line.

- **Rulers** group limits by account. A single limit fills the row. When there’s room, the shorter limit sits on the left and the week or month on the right. In a narrow window they stack in that order. Each Codex account has its own row. When a reported five-hour limit resets on the main Claude row or a Codex account, both the dashboard and sidebar show 0% while another limit is active. Once all of an account’s limits have reset, it says **Awaiting reading** instead. On narrow bars, point at the forecast for the full reset date and time, or at the pace for the difference in percentage points. The full times use year-month-day and local time, such as **26-11-27 11:30**. The header shows the time zone when space allows.
- **Bar scale.** The labels show 0%, 50% and 100% of the limit. Small ticks mark hours on five-hour bars, days on weekly bars and Mondays on monthly bars. Colored segments show estimated project shares. Five-hour bars use the theme’s accent color. Copilot’s monthly bar also shows the age of the reading.
- **Charts** compare recorded usage, even pace and the projection. Shading marks breaks and days off. The even pace and the projection stay flat during those times. The monthly charts for Copilot and Vibe use one step per day. Two charts fit side by side from 900 px, three from 1200 px. When the charts don’t fit or there are four or more, switch charts using their names or the arrows. Press Tab to focus a chart control, then Enter or Space to activate it.
- **Recent surges** appear as a second dashed projection when usage rises by at least two percentage points over at least 20 minutes and that rate would use up the weekly limit within eight hours of the latest reading and before reset.
- **Burning now** shows the projects active in the last hour, including sessions outside Herdr. Where project data is available, it estimates hourly usage and the cost of 1% of the limit. Copilot uses credits or premium requests.

## Where it went

- **Range** compares the last 24 hours, 7 days, 30 days or all history (`1` to `4`) with the previous period where available. It shows tokens, their split and costs.
- The **Projects** list shows tokens, cost and share alongside a sparkline. Click a row to filter the dashboard, or an open project’s name to visit its space. The same color identifies a project throughout. Parent folders or machine names distinguish projects with the same name.
- **Bars and biggest sessions.** The bars stack usage by project for each hour, day or week. The sessions list includes sessions at or above the range’s average.
- **Models and machines.** Compare tokens and costs by agent, model and machine. Expand a machine to see devcontainers and plugin evals. Copilot’s group includes its Claude and GPT calls. **Other models** includes third-party models used through Claude Code or Codex and Copilot calls on your own key, marked **Copilot (BYOK)**.
- **Keyboard.** Tab also reaches the rulers, the projects, the rows of **Burning now** with an agent at work, and the groups and machines that fold. Enter or Space does what a click does.

## The year

The calendar shows the last twelve months, busiest day, active days and longest streak. Separate bars show peak usage in up to six earlier weeks and up to twelve earlier Copilot months. A week without a record, for example because you didn’t use the agent, keeps an empty place with a thin line, so the rows of all agents show the same weeks. Bars turn amber at 85% and red at 100%. In a narrow window the calendar scrolls sideways and starts at the newest week.

If Codex briefly reports a later reset and then returns to the original window, the temporary window is omitted. A dashed outline marks a week that ended early. Hover to see how long it lasted and how early it reset.

## The sidebar widget

Each subscription gets a row. The bar follows the most urgent limit. The bars grow to fill the space when every row has just one percentage. When a row needs two, the figures line up in two columns, as **47% 5h** on the left and **82% W** on the right. While no five-hour window runs, another short limit that does takes the left column, as **12% 1h**. When both a month and a week are active, the left column shows the month and the right shows the week. A sidebar narrower than 220 px shows only the percentage of the most urgent limit, with the figures in the tooltip. A subscription that has neither of those windows, such as Copilot’s month, shows the monthly percentage with an **M** in the right column. Copilot Chat and Completions stay in the dashboard and Simple mode. The sidebar shows them unless **Collection → Copilot Chat** is off. The forecast line under the rows follows **Collection → Forecast**. A saved personal or work Codex account that is not the signed-in account gets its own row, directly under **Codex**. Hide a Codex account from the sidebar in Settings or on the dashboard; the widget itself has no hide button. Click the readings to open the dashboard or the compact list in [Simple mode](#simple-mode). The widget starts at 62 px, grows to 84 px for three rows and reaches 150 px for six. Extra rows scroll. A custom height stays in place.

- **Forecast.** The footer highlights the limit expected to run out first. Exhausted limits keep their 100% bars. If a subscription has several exhausted limits, the sidebar shows the one that resets last. If all are exhausted the forecast stays blank. When all readings are fresh with room to spare and no recent surge, it says “both will last” or “all will last”.
- **Hover.** Point at a row to preview its forecast or reset time. Move away to restore the summary. In the collapsed sidebar, hover a logo or percentage.
- **Freshness.** Claude, Copilot, Mistral Vibe, Antigravity, Codex CLI and imported readings older than six hours appear dimmed. The footer prioritizes fresh forecasts. After the last known window resets, **Awaiting reading** appears until the next report. An agent that has never reported a quota has no limit row. A fresh 0% is a valid reading.
- **Refresh.** Click the refresh icon for an immediate local poll. While Herdr is active, the widget checks Claude and Copilot caches and imported files every minute, Codex every five minutes. It also receives dashboard results. The widget skips agents disabled in **Collection**. Imported files remain independent. [Online checks](#online-quota-checks) have separate switches.

## Keys

- **Simple mode** — `r` refreshes local limits, `h` toggles Hide Names and Escape closes the list.
- **Dashboard** — `1` to `4` select the range, `r` refreshes, and `h` [hides names](hide-names.md). Escape clears a project filter first, then closes the dashboard.
- **Settings** — Tab and Shift-Tab move between controls. Enter or Space activates a focused button or switch. Escape goes back from setup or link confirmation. If you opened setup while editing an account name, Escape returns to the unfinished name. Press Escape again to cancel the edit. The X closes Settings directly.

To toggle Codex email addresses in either dialog, bind `agent-usage.emails` in the `mod:agent-usage` section of your `keys.json`. It has no default key. For example, this assigns E while Agent Usage has focus.

```json
{
  "mod:agent-usage": {
    "e": "agent-usage.emails"
  }
}
```

The shortcut changes the **Emails** switch in **Settings → Subscriptions**. **Hide names** keeps addresses hidden regardless of that switch.

The default `keys.json` binds `cmd-shift-u` to `mod.open:agent-usage` in `global`. You can also bind `agent-usage.refresh`, `agent-usage.day`, `agent-usage.week`, `agent-usage.month`, `agent-usage.all`, `agent-usage.names`, `agent-usage.claude`, `agent-usage.codex`, `agent-usage.copilot`, `agent-usage.mistral`, `agent-usage.agy` and `agent-usage.settings` (also available as `agent-usage.providers`).

## Where the figures come from

By default the collector reads files on each machine. Two kinds of optional checks go online. [Online quota checks](#online-quota-checks) ask an enabled CLI to contact its provider. [omp’s online limits](#omp) ask omp, which contacts every service it has a login for. If your omp uses its own login server, omp also reads its recorded limits from there.

Tokens include input, output, cache writes and cache reads. Claude Code and OpenCode report costs. Agent Usage estimates Codex costs from its price table and other model costs from your [custom prices](#models). The ≈ symbol marks an estimate. Copilot charges appear in [credits or requests](#copilot-quota-and-charges).

- **Claude Code and Codex.** The [collector](../packages/agent-usage/mods/agent-usage/collect.mjs) reads Claude Code transcripts and cost records in `~/.claude/projects` and Codex sessions in `~/.codex/sessions`. It uses ripgrep when available.
- **GitHub Copilot CLI.** The collector reads `~/.copilot/session-state/<session>/events.jsonl` or the corresponding folder under `COPILOT_HOME`. [Quota and charge details](#copilot-quota-and-charges) explain why project usage can differ from the account balance.
- **Mistral Vibe.** The collector reads unified sessions under `~/.vibe/logs/session/unified` or the corresponding folder under `VIBE_HOME`. **Biggest sessions** shows the title from the session summary when available. Vibe deletes a helper’s session folder when the helper closes. If Agent Usage never scanned that folder, the helper’s tokens are missing from the totals.

  Each successful reply counts once, even if it appears in both a journal and a session log. Cached input appears separately. Agent Usage reads complete entries from uncompressed logs. In the older journal format, Vibe deletes most replies about two turns later and keeps only the session’s total. Replies already recorded keep their original dates. What the total gained between two scans counts between them, on the day of the first reply still known from there or, without one, of the later scan. So days are most exact when you open the dashboard often. What a session had used before its first scan, apart from the replies still there, counts toward its start date. Each reply counts under the model that Vibe recorded for it. Tokens without a recorded model use the session’s current one.
- **Antigravity CLI.** The collector reads planner responses in `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl`, once per step. Session titles, projects and subagent details come from `conversation_summaries.db` when available. The project can also come from `history.jsonl`. Agy models stay in their own group, with no price.
- **OpenCode.** The collector reads `~/.local/share/opencode/opencode.db` read-only through Node’s built-in `node:sqlite`, or the `sqlite3` command when Node lacks read-only SQLite support. It honors `XDG_DATA_HOME` and `OPENCODE_DB`. If the database is locked or unreadable, or neither SQLite reader is available, Agent Usage skips the OpenCode scan and still collects the other agents. OpenCode 2 assistant replies and compaction usage count toward tokens and reported dollars. Older databases and sessions awaiting migration are supported. A zero or missing cost shows as “no price”. OpenCode has no quota reading of its own. If you use a Claude or ChatGPT subscription through OpenCode, those calls consume the subscription’s quota. The built-in quota breakdown can only attribute that usage to projects recorded by Claude Code or Codex.
- **Codex session limits.** The collector skips copies of a parent session’s readings in subagents and model-specific limits such as Spark. A drop of at least three percentage points within the same window needs a second low reading at least ten minutes later to confirm a reset.
- **Claude limits.** The built-in reader uses [the statusline cache](#set-up-claude-code) at `~/.claude/statusline/.usage-cache.json`. An idle session can write an older reading over a newer one. A custom statusline that tracks the last reading per session (`week.seen`) can report a reset immediately. Otherwise the reader waits for a second low reading at least ten minutes later, with no intervening higher reading.
- **Plugin evals.** Each `claude plugin eval` session has its own config folder. Agent Usage reads results from `evals/results` or the folder the plugin manifest specifies. It counts costs under the plugin’s project. Tokens require a retained trace (`--keep-temp`) and stay in history once read. Look under **Machines → Plugin evals**. Results written elsewhere with `--output-dir` are outside the scan.
- **Other machines.** Herdr runs the same collector with `sh` and `node` on each connected machine, reusing a copy in `~/.cache/herdr-agent-usage`. A machine that fails, lacks Node.js or takes longer than 120 seconds appears as **unreachable**. The timeout includes copying the collector. If a machine reports that Node.js is missing, the scan stops waiting for that machine immediately.
- **Devcontainers.** Docker discovery is on by default for Claude Code and Codex. The project includes its containers’ usage. If Docker fails, **Machines** shows the error. Change discovery in [Collection](#collection).
- **History.** Each machine keeps daily totals and window readings in `~/.local/state/herdr-usage/` so usage can outlive the transcripts. Copilot months are in `copilot.json`. For each Vibe session, `mistral.json` keeps the project, model and token total, the total at earlier scans, and the sequence number, timestamp, token counts and model of each accepted reply. A reply recovered later moves its tokens to its own date. Antigravity totals in `agy.json` use conversation IDs so a project identified later counts only once. If part of a transcript disappears, Agent Usage keeps the saved daily total for that conversation and model. Older totals without IDs are preserved. Agent Usage can’t reliably repair duplicates in those totals.
- **Herdr worktrees.** A worktree counts under its repository when the collector sees one matching folder. If it sees none or several, it groups the branches under their shared folder. Each machine saves a full local recovery copy in `worktrees.json`. Older collectors read only project totals from `history.json`, so the breakdown stays on that machine.
- **Upgrading history.** Agent Usage checks file dates or OpenCode message times against saved totals. It checks earlier replies in a growing transcript and accounts for counts Copilot added at shutdown. Missing transcripts or unreliable dates can leave older totals inaccurate. A file’s dates cannot prove that the older collector could read it.
- **Codex prices.** Each refresh applies the dated `CODEX_PRICES` table in `collect.mjs` to saved usage, including past GPT-6.3 Astra sessions. A missing model shows “no price”.

On the first scan, the dashboard shows local figures as soon as they are ready and adds other machines as they reply. **Partial** means the totals can still change. Look under **Machines** to see which ones are still reading. If this computer fails to answer within 120 seconds, use **Try again**.

If the local collector fails, hover over the error beside **Try again** for details. **Hide Names** conceals error details that could include personal paths.

On refresh, the previous complete figures stay visible until the scan finishes. If those figures no longer match your agent selection, the dashboard shows partial results as on the first scan. The dashboard keeps your project filter while waiting for replies, with its X to clear it, and clears it if the finished scan no longer includes that project. The full dashboard refreshes every five minutes while open and Herdr is active, or every two minutes while an agent is working.

### How automatic model classification works

Claude Code and Codex can run third-party models through a gateway or a local service such as Ollama. Some records report the default Claude model’s price for an unfamiliar model. Agent Usage excludes that price when it recognizes a third-party model.

- **Claude Code.** A model counts as Other if it appeared only in sessions with an unknown model price. Names containing `claude` stay in the Claude group to allow for newer Claude models.
- **Codex.** A model counts as Other if it ran only through providers other than OpenAI and has no price in the built-in table.

Each machine remembers its findings in `~/.local/state/herdr-usage/models.json`. A gateway can disguise a model behind a different name, and a custom price list can affect automatic detection. Correct these cases in [Models](#models).

**Other models** count toward usage totals, projects, bars and the calendar. A session that mostly used them shows the group’s icon in **Biggest sessions**. Their costs require a custom price. Classifying a model as Other removes its tokens from the subscription’s project breakdown. The provider’s reported quota percentage stays unchanged.

### Copilot quota and charges

**How fresh is the balance?** By default Agent Usage uses the newest saved quota across machines, including snapshots in older session files. Each cache entry keeps a separate monthly history, even when two accounts reset at the same time. Sending a message can add tokens without updating that balance. To refresh the cache manually, run `/usage` in Copilot CLI, then press `r` on the dashboard. Agent Usage reads the saved file and never parses the command’s screen output.

Copilot CLI and VS Code’s Copilot can update `copilot-user-cache.json`. Older CLI versions may keep the response in memory only. The collector looks in `COPILOT_CACHE_HOME` if set, otherwise in the platform’s cache folder.

| Platform | Default folder |
|---|---|
| macOS | `~/Library/Caches/copilot` |
| Linux | `$XDG_CACHE_HOME/copilot` or `~/.cache/copilot` |
| Windows | `%LOCALAPPDATA%\copilot` |

**What counts toward the limit?** The monthly balance (`premium_interactions`) covers all clients, including VS Code and github.com. Agent Usage can only attribute charges to the CLI sessions it reads. It estimates the built-in ruler’s project segments from those sessions, so work done in other clients can appear under CLI projects. A CLI reading [linked](#link-two-readings) to the cache keeps that split. A CLI reading that isn’t linked has none.

Copilot Free shows **Chat** and **Completions** separately with the amount remaining and the age of each reading. The sidebar prefers live Chat, then Completions, then the premium reading. An unlimited or zero premium allowance has no premium chart. Session usage still appears. Calls billed to your own key appear under **Other models** and stay outside Copilot’s limit.

**Which unit is shown?** Agent Usage uses one unit across machines for the entire collection.

- **AI Credits** appear when the newest built-in reading indicates token-based billing (`token_based_billing`) and at least one call records credits. Each unit of `usage.copilotUsage.totalNanoAiu` is a billionth of a credit. Calls missing this field have no credit figure, so the total can be incomplete.
- **Premium requests** use the call’s multiplier (`usage.cost`) in all other cases. If the plan lists its allowance in credits but no call records credits, the allowance stays in credits. **Burning now** omits the rate because the units differ.

Older CLI versions may record only output tokens on a reply. Agent Usage adds input, cache tokens and the request charge when a one-call shutdown summary matches that reply. Otherwise it counts the output tokens alone. Copilot sessions in devcontainers are outside the scan.

### Limits from a statusline of your own

The [bundled helper](../packages/agent-usage/mods/agent-usage/claude-statusline.mjs) is a working example. To use your own writer, read [Claude Code’s JSON input](https://code.claude.com/docs/en/statusline) once from stdin. Keep printing your display to stdout. Save only the quota fields in `~/.claude/statusline/.usage-cache.json`. The same instructions are available under **Custom statusline → Copy format guide**.

| Input field | Cache key | Value |
|---|---|---|
| `rate_limits.seven_day.used_percentage` | `sevenDay` | Percentage used, 0–100 |
| `rate_limits.seven_day.resets_at` | `sevenDayResets` | Unix seconds × 1,000 |
| `rate_limits.five_hour.used_percentage` | `fiveHour` | Percentage used, 0–100 |
| `rate_limits.five_hour.resets_at` | `fiveHourResets` | Unix seconds × 1,000 |

Example cache with illustrative timestamps in Unix milliseconds

```json
{
  "sevenDay": 42,
  "sevenDayResets": 1800259200000,
  "fiveHour": 11,
  "fiveHourResets": 1800007200000
}
```

Use the actual reset times. The Claude cache and the [local quota file](#add-a-local-quota-source) have different formats. Only include a Claude window when both fields are present. Zero is valid. If neither window is present, leave the file untouched. Replace the file atomically and keep it private. Agent Usage uses the file’s modification time for the age of the reading. Existing scripts using ISO reset dates or the optional `week` history can keep writing them. The bundled helper writes that history too, and a `fiveHourWindow` of the same shape: it keeps each Claude Code session's last reading, so an idle session redrawing an older reading can't lower the cache, while a reset of the limit inside the window still shows at once.

---

[Back to the README](../README.md)

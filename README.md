<div align="center">

<img src=".claude-plugin/icon.png" width="88" alt="">

# session-radar

**See which of your Claude Code sessions need you.**

[![Tests](https://github.com/AkashShivanand/session-radar/actions/workflows/test.yml/badge.svg)](https://github.com/AkashShivanand/session-radar/actions/workflows/test.yml)
[![Claude Code 2.1.331+](https://img.shields.io/badge/Claude%20Code-2.1.331%2B-d97757)](https://code.claude.com)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)
![Sends nothing](https://img.shields.io/badge/network-none-2ea44f)

[Install](#install) · [What you see](#what-you-see) · [Try it](#three-things-to-try) · [Privacy](#privacy-what-it-reads-writes-and-runs) · [Options](#options) · [Help](#if-something-looks-wrong)

</div>

<br>

Run three Claude Code sessions on one project and one of them is always waiting:
for a permission, for an answer, for you. You only find out when you go looking.

session-radar is a pane beside the chat. It lists every session of the project you
are in and puts the ones waiting on you at the top, with what they are waiting for.

<p align="center">
  <img src="assets/pane.png" width="640" alt="The session-radar pane. Under 'Needs you · 1', a boxed session 'Checkout flow fixes' asks 'Permission for Bash' at 'Step 3 of 5 · Run the migration'. Under 'Working · 1', 'Website redesign' is at 'Step 1 of 6'. Under 'Quiet · 3', two idle sessions and 'Hosting setup', closed 5 hours ago.">
  <br>
  <sub>The pane in terminal Claude Code, with sample sessions.</sub>
</p>

- **Knows the moment a session stops for you**, whether for a permission prompt or a question, and names the tool it is asking about.
- **Shows task progress** of the sessions that are working: "Step 3 of 5 · Run the migration".
- **Tells you even with the pane closed**, through a line under the prompt and a short notice.
- **Keeps nothing but a few status lines on your own computer.** It reads no transcript, sends nothing anywhere, and never changes what a session does.

## Install

In Claude Code, type:

```
/plugin install session-radar --marketplace AkashShivanand/session-radar
```

Or from a terminal:

```bash
claude plugin install session-radar --marketplace AkashShivanand/session-radar
```

That's all. There is nothing to set up: every option has a default, so you can
ignore a notice that the options are "not yet set".

| You need | Notes |
|---|---|
| Claude Code **2.1.331** or later | An older Claude Code skips the plugin instead of failing. |
| Terminal Claude Code or the desktop app's Code tab | The VS Code panel is built for but [not yet confirmed](#support). |

Sessions that were already open join the board once they restart, or after
`/reload-plugins` in each. Nothing from before the install is shown.

## What you see

| Mark | Section | What it means |
|:---:|---|---|
| boxed | **Needs you** | Stopped at a permission prompt or a question. Shows which tool it is asking about. Clears the moment you answer. |
| ◐ | **Working** | A turn is running. Shows the task step it is on. |
| ! | **Working** · *Not responding* | It said it was working, then went silent for a minute. The board would rather admit doubt than show a stale "working". |
| ○ | **Quiet** · idle | Open, between turns. |
| · | **Quiet** · *closed* | Ended. In a terminal, select it to copy the command that resumes it. |

- A scheduled job that ran many times takes one line, showing its latest run ("×11").
- A terminal window closed without `/exit` shows as closed a minute later.
- "· here" marks the session you are in.
- Click a desktop session's name (↗) to go to it.
- When nothing is waiting, the pane says so: **Nothing needs you**.

### Without the pane

You don't have to keep it open. Close it and session-radar still lets you know:

- A line under the prompt: **1 other session needs you: Checkout flow fixes**.
- A short notice the moment another session starts waiting.

`/sessions` opens the pane again. If you close it by hand, it stays closed in new
sessions until you run `/sessions`.

## Three things to try

No account, sign-in or setup. Each works a minute after installing.

<details open>
<summary><b>1. See a session stop for you</b></summary>

1. Open two Claude Code sessions in the same project.
2. In the first, ask: *"create a file called notes.txt"*.
3. In the second, run `/sessions`.

The first session appears boxed under **Needs you** with **Permission for Write**.
Answer the prompt and the box goes.
</details>

<details>
<summary><b>2. Watch task progress from another session</b></summary>

1. In one session ask: *"make a three step plan to summarise the README, then do it"*.
2. In the other, watch the pane.

It shows under **Working** with **Step 1 of 3** and the step's name, moving as the
work goes.
</details>

<details>
<summary><b>3. Leave the pane closed</b></summary>

1. Close the pane.
2. Repeat the first example.

A short notice appears in the session you are in, and the line under the prompt
says **1 other session needs you**.
</details>

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/how-it-works-dark.gif">
    <img src="assets/how-it-works-light.gif" width="800" alt="Animation: Sessions A, B and C each write their own status to status files on your computer. Session B stops and needs you; the pane, in whichever session you look at, reads the files every 5 seconds and shows Session B under needs you. Once it is answered, the pane goes back to Nothing needs you.">
  </picture>
</p>

Each session keeps one small status file about itself, updated as things happen:
a turn starts, a prompt appears, a task step moves on. It also refreshes the file
every 20 seconds so the others know it is still there. While the pane is on screen
it reads your project's status files every 5 seconds; with it closed, every 15
seconds, for the line under the prompt and the notices. Everything stays on your computer.

## Privacy: what it reads, writes and runs

This is the whole list.

| What | Exactly |
|---|---|
| **Writes** | One small file per session in the plugin's own data folder (`CLAUDE_PLUGIN_DATA/sessions`). It holds: the session's id, its project folder and worktree name, its title, its state, the name of the tool a prompt is about, how many task steps are done and the current step's name, whether a schedule started it, whether it runs in a terminal or a script, the desktop app's id for the session when it runs there, and two times. |
| **Keeps** | That file while the session is on the board. **36 hours** after a session last ran (you can change it) the file is emptied. Clearing a conversation empties it at once. Nothing is kept anywhere else. |
| **Reads** | Those files, never a transcript. Three settings of Claude Code's own process: `HOME` (your home folder; `USERPROFILE` on Windows), `CLAUDE_CODE_ENTRYPOINT` (a scripted run or an interactive one) and `CLAUDE_CODE_HOST_SESSION_ID` (the desktop app's id for the session). Its data folder's path, from Claude Code. Whether a project folder holds a `.git` folder, without opening it. |
| **Sends** | Nothing. It makes no network request. It runs one program only when you click a session's name: your computer's own opener (`open` on a Mac), given that session's link, so the desktop app shows it. |
| **Never stores** | What you typed, what a tool was asked to run, or any path but the project folder. |
| **Never changes** | What a session does. Every hook passes its event on untouched. It answers no permission prompt; it only notices that one is up. It steps into no tool call except the task-list and question tools, so moving a running command to the background and live tool output work as always. |

The session title and the step name are the only words that come from a
conversation. Both are cut to 80 characters. Turn step names off in the options if
you prefer. When your organisation has a data rule in force, neither is written.

If you set the optional busy file, the plugin also checks whether that one file
exists and reads its first 200 characters.

<details>
<summary><b>For reviewers: every hook and why it is there</b></summary>

| Hook | Why |
|---|---|
| `session.start` | Writes this session's first status, starts the 20-second refresh and the 5-second read, opens the pane, adds `/sessions`. |
| `classic.SessionStart`, `classic.UserPromptSubmit` | Read the session's title (cut to 80 characters) and whether a schedule started it. The prompt text is never read or kept. |
| `turn.start`, `turn.complete` | Mark the session working or idle. |
| `classic.PermissionRequest` | Notes that a permission prompt is up, to show "Needs you". Passes the event on unchanged; never answers it. |
| `tool.run` on Write, Edit, NotebookEdit, WebFetch, WebSearch | Notes that a prompt for that call was answered. These tools never stream or move to the background. |
| `classic.PostToolUse`, `classic.PostToolUseFailure`, `classic.PermissionDenied` | Note that any other call is over. Observe only. |
| `tool.call` on the task-list and question tools | Count task steps; mark a question as "Needs you". |
| `session.end` | Marks the session closed, or empties its file after `/clear`. |
| `ui.close`, `command.run`, `ui.render` | Remember a pane you closed, answer `/sessions`, draw the pane. |
| Pressing a session's name | Runs the computer's opener (`open`, `rundll32 url.dll,FileProtocolHandler` or `xdg-open`) with that session's `claude://claude.ai/epitaxy/local_…` link; nothing else, and only on a press. |

All writes go to the plugin's own data folder. The file name is the session id, or
an emptied file reused, because plugins cannot delete files.
</details>

## Options

Run `/plugin configure session-radar` in Claude Code, or set them when installing
with `--config key=value`.

| Option | What it does | Default |
|---|---|---|
| Show step names | Show the step a session is on, not only the count | on |
| Tell me when another session needs me | A short notice in this session | on |
| Count waiting sessions under the prompt | A line under the prompt | on |
| Hide sessions that have not run for (hours) | When a session leaves the board and its status is erased (at most 720) | 36 |
| Busy file | A file whose presence means something shared is in use, shown at the top while it exists | empty |
| Busy file heading | The words shown while that file exists | Busy |
| Extra folders per project | `project=folder`, comma separated. Name the project by its folder name, or by its full path (`~/work/site=~/shared`) when two projects share a name | empty |

## Limits

- It only knows sessions that have the plugin loaded.
- **Projects:** a session in a subfolder joins its project's board only when the project is a git repository. A folder holding several projects, such as `~/Documents`, is not one project; nor is your home folder.
- **Long commands:** after you allow a long shell command or an MCP tool, the session can stay under "Needs you" until that command finishes. Watching those calls more closely would turn off moving them to the background.
- **Names:** a session has no title during its first turn. Until one arrives it is named by its worktree, or by when it started ("Started 01:10").
- **Desktop app:** a session between turns shows as idle, never closed, because the app stops and restarts it out of sight. A session's pane updates while that session is open.
- Click a session's name (↗) to open it in the desktop app; in a terminal the name is a link. A session running in a terminal window can be named but not opened.
- Cloud sessions and sessions over SSH or in WSL are not shown.
- An organisation can switch off plugins of this kind; then it does nothing.

## If something looks wrong

| You see | Do this |
|---|---|
| The pane is empty, or shows only this session | Other sessions appear once they start or restart with the plugin. Restart them, or run `/reload-plugins` in each. |
| `/sessions` is not in the command list | That session was open before the plugin was installed or updated. Restart it, or run `/reload-plugins`. |
| Nothing shows at all, or "hooks module did not load" | Your Claude Code is older than 2.1.331. Update it. |
| A session is named "Started 01:10" | It has no title yet. Titles arrive from a session's second turn. |
| A session says "Not responding" | It said it was working, then sent nothing for a minute. Look at it; it may have been closed or hung. |
| The pane was closed and won't come back | Run `/sessions`. |
| You want no notices | Turn off "Tell me when another session needs me" and "Count waiting sessions under the prompt". |

## Removing it

```bash
claude plugin uninstall session-radar
```

Then delete its data folder if you want the status files gone. It is under
`~/.claude/plugins/data/` and its name starts with `session-radar`. The files hold
only what is listed under [Privacy](#privacy-what-it-reads-writes-and-runs).

## Support

Built and looked after by [Akash Kumar](https://github.com/AkashShivanand), as
time allows. Questions and bugs: [open an issue](https://github.com/AkashShivanand/session-radar/issues).
The plugin system it relies on is still changing, so a Claude Code update can break
it; fixes for breakage come first.

**Tested** with Claude Code 2.1.331 on macOS: in real terminal sessions (the pane, a
permission prompt, `/exit`, project matching), in real desktop-app sessions, and by
20 automated tests covering the terminal, desktop and VS Code panes. Not yet
confirmed in a real VS Code session, or on Windows or Linux. Every push is validated
and tested on Linux against the newest Claude Code.

<details>
<summary><b>Working on it</b></summary>

```bash
claude plugin validate . --profile directory   # what the directory checks
claude plugin test .                             # the 20 tests
```

The logic that turns status files into rows is in `hooks/model.ts`, with no engine
calls. The hooks and the pane are in `hooks/register.tsx`. See
[CHANGELOG.md](CHANGELOG.md) for what changed.
</details>

<div align="center">
<sub>MIT licence · made by Akash Kumar</sub>
</div>

# session-board

**See which of your Claude sessions need you.**

When you run several Claude Code sessions on one project, some of them stop and wait:
for a permission, for an answer, for you. session-board is a pane beside the chat that
lists every session of the project you are in, with the ones that need you on top.

![The session-board pane: one session boxed under "Needs you" asking permission for Bash at step 3 of 5, one session under "Working" at step 1 of 6, and three quiet sessions, one of them closed 5 hours ago](assets/pane.png)

*The pane in terminal Claude Code, with sample sessions.*

**Where you see it:** the pane and `/sessions` work in terminal Claude Code. The
desktop app's Code tab does not show plugin panes or plugin commands yet, so there
you get no pane; its sessions still report their status and appear on the board in
your terminal. The VS Code panel is built for but not yet confirmed in a real
session (see [Support](#support)).
It tells you which session to go to; it cannot take you there.

## Install

In Claude Code:

```
/plugin install session-board --marketplace AkashShivanand/session-board
```

Or from a terminal:

```bash
claude plugin install session-board --marketplace AkashShivanand/session-board
```

There is nothing to set up: every option has a default, so you can ignore a notice
that its options are "not yet set". Needs Claude Code 2.1.331 or later; an older
Claude Code does not load it. Sessions
that were already open show up after they restart. Nothing from before the install
is shown.

## What you get

- **Needs you.** A session stopped at a permission prompt or a question, with the
  name of the tool it is asking about. It clears the moment you answer.
- **Working.** A turn is running, with the task step it is on.
- **Not responding.** A session that said it was working and then went silent for a
  minute. The board would rather admit doubt than show a stale "working".
- **Quiet.** Idle and closed sessions, one line each. A scheduled job that ran many
  times takes one line, its latest run. In a terminal, select a closed session to
  copy the command that resumes it. A terminal window closed without `/exit` shows
  as closed a minute later.
- **Without the pane.** A line under the prompt counts the other sessions waiting on
  you, and a short notice appears when one starts waiting.

`/sessions` opens the pane. Close it by hand and it stays closed in new sessions.

## Three things to try

No account, sign-in or setup is needed. Each of these works a minute after installing.

1. **See a session stop for you.** Open two terminal Claude Code sessions in the same
   project.
   In the first, ask Claude to do something that needs your permission, such as
   "create a file called notes.txt". In the second, run `/sessions`. The first
   session is boxed under "Needs you" with "Permission for Write". Answer the prompt
   and the box goes.
2. **Watch task progress from another session.** In one session ask "make a three
   step plan to summarise the README, then do it". In the other, the pane shows it
   under "Working" with "Step 1 of 3" and the step's name, moving as it goes.
3. **Leave the pane closed.** Close the pane, then repeat the first example. A short
   notice appears in the session you are in, and a line under the prompt says
   "1 other session needs you".

## What it reads, writes and runs

This is the whole list.

- **Writes** one small file per session, in the plugin's own data folder
  (`CLAUDE_PLUGIN_DATA/sessions`). The file holds: the session's id, its project
  folder and worktree name, its title, its state, the name of the tool a prompt is
  about, how many task steps are done and the name of the current step, whether a
  schedule started it, whether it runs in a terminal, and two times.
- **Keeps** that file for as long as the session is on the board. 36 hours after a
  session last ran (you can change the number) its file is emptied. Clearing a
  conversation empties it at once. Nothing is kept anywhere else.
- **Reads** those files. It never opens a transcript. It also reads two settings of
  Claude Code's own process: `HOME`, to know your home folder, and
  `CLAUDE_CODE_ENTRYPOINT`, to tell a scripted run from an interactive one. To decide
  whether a session in a subfolder belongs to a project, it checks whether the
  project folder holds a `.git` folder (it does not open it).
- **Runs** no program and makes no network request.
- **Never stores** what you typed, what a tool was asked to run, or any file path
  other than the project folder.
- **Never changes** what a session does. Every hook passes its event on untouched. It
  steps into no tool call except the task-list and question tools, so moving a running
  command to the background and live tool output work as they always do.

The title and the step name are the only words that come from a conversation. Both
are cut to 80 characters. Turn step names off in the options if you prefer. When your
organisation has a data rule in force, neither is written at all.

If you set the optional busy file, the plugin also checks whether that one file
exists and reads its first 200 characters.

## Options

Set them in the config menu.

| Option | What it does | Default |
|---|---|---|
| Show step names | Show the task step a session is on, not only the count | on |
| Tell me when another session needs me | A short notice in this session | on |
| Count waiting sessions under the prompt | A line under the prompt | on |
| Hide sessions that have not run for (hours) | When a session leaves the board and its status is erased (at most 720) | 36 |
| Busy file | A file whose presence means something shared is in use | empty |
| Busy file heading | The words shown while that file exists | Busy |
| Extra folders per project | `project=folder`, comma separated. The project is its folder name, or its full path (`~/work/site=~/shared`) when two projects share a name | empty |

## Limits

- It only knows sessions that have the plugin loaded.
- A session opened in your home folder is not part of any project. Its board shows
  only other sessions opened in the home folder itself.
- A session in a subfolder joins its project's board only when the project is a git
  repository. A folder that holds several projects, such as `~/Documents`, is not
  one project: a session opened there shows only sessions opened in that same folder.
- After you allow a long shell command or an MCP tool, the session can stay under
  "Needs you" until that command finishes. Watching those calls more closely would
  turn off moving them to the background.
- The desktop app's Code tab shows no pane and no `/sessions` command: the app does
  not show plugin panes or commands yet. Desktop sessions still appear on the board
  in a terminal.
- A session has no title during its first turn. Until one arrives it is named by its
  worktree, or by when it started ("Started 01:10").
- In the desktop app a session between turns shows as idle, never as closed: the app
  stops and restarts it out of sight.
- It cannot open another session for you. No documented way exists yet.
- Cloud sessions and sessions over SSH or in WSL are not shown.
- An organisation can switch off plugins of this kind; then it does nothing.

## If something looks wrong

- **The pane is empty, or shows only this session.** Other sessions appear once they
  start or restart with the plugin installed. Restart them, or run `/reload-plugins`
  in each.
- **Nothing shows at all, or you see "hooks module did not load".** Your Claude Code
  is older than 2.1.331. Update it.
- **A session is named "Started 01:10".** It has no title yet. Titles arrive from a
  session's second turn.
- **A session says "Not responding".** It reported that it was working and then sent
  nothing for a minute. Look at that session; it may have been closed or have hung.
- **The pane was closed and will not come back.** Run `/sessions`.
- **You want no notices.** Turn off "Tell me when another session needs me" and
  "Count waiting sessions under the prompt" in the options.

## Removing it

Uninstall the plugin, then delete its data folder if you want the status files gone.
They hold only what is listed above.

## Support

Built and looked after by one person, as time allows. The plugin system it relies on
is still changing, so a Claude Code update can break it; fixes for breakage come
first.

Tested with Claude Code 2.1.331 on macOS: in real terminal sessions (the pane, a
permission prompt, /exit, project matching), in real desktop-app sessions (their
status on the board), and by automated tests for the terminal, desktop and VS Code
panes. Not yet confirmed in a real VS Code session, or on Windows or Linux. Every push
is validated and tested on Linux against the newest Claude Code.

Licence: MIT.

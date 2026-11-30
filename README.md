# session-board

**See which of your Claude sessions need you.**

When you run several Claude Code sessions on one project, some of them stop and wait:
for a permission, for an answer, for you. session-board is a pane beside the chat that
lists every session of the project you are in, with the ones that need you on top.

```
Needs you · 1
╭──────────────────────────────────────────╮
│ Checkout flow fixes                   1m │
│ Permission for Bash                      │
│ Step 3 of 5 · Run the migration          │
╰──────────────────────────────────────────╯
Working · 1
◐ Website redesign                      now
  Step 1 of 6 · Redesign the first fold
Quiet · 2
○ Publish approved posts ×11            47m
· Hosting setup                   closed 5h
```

It works in the terminal, in the desktop app's Code tab and in the VS Code panel.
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

Needs Claude Code 2.1.331 or later; an older Claude Code does not load it. Sessions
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
  copy the command that resumes it.
- **Without the pane.** A line under the prompt counts the other sessions waiting on
  you, and a short notice appears when one starts waiting.

`/sessions` opens the pane. Close it by hand and it stays closed in new sessions.

## Three things to try

No account, sign-in or setup is needed. Each of these works a minute after installing.

1. **See a session stop for you.** Open two Claude Code sessions in the same project.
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
  session's last activity (you can change the number) its file is emptied. Clearing a
  conversation empties it at once. Nothing is kept anywhere else.
- **Reads** those files, and nothing else. It never opens a transcript. It also reads
  the `HOME` setting of Claude Code's own process, to know which folder is your home.
- **Runs** no program and makes no network request.
- **Never stores** what you typed, what a tool was asked to run, or any file path
  other than the project folder.
- **Never changes** what a session does. Every hook passes its event on untouched.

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
| Hide sessions quiet for (hours) | When a quiet session leaves the board | 36 |
| Busy file | A file whose presence means something shared is in use | empty |
| Busy file heading | The words shown while that file exists | Busy |
| Extra folders per project | `project=folder`, comma separated. The project is its folder name, or its full path (`~/work/site=~/shared`) when two projects share a name | empty |

## Limits

- It only knows sessions that have the plugin loaded.
- A session opened in your home folder is not part of any project. Its board shows
  only other sessions opened in the home folder itself.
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

Tested with Claude Code 2.1.331 on macOS: in real sessions in the desktop app, in a
real terminal session (loading, the pane, project matching), and by automated tests
for the terminal and VS Code. Every push is validated and tested against the newest
Claude Code.

Licence: MIT.

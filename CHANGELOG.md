# Changelog

## 1.1.0

- **Open a session from the pane.** In the desktop app (and VS Code), click a
  session's name, marked ↗, to go to it. The click hands that session's link to
  your computer's own opener (`open` on a Mac). In a terminal the name is a plain
  link. This is the one program session-radar ever runs, and only on a click.
- Each session also records the desktop app's own id for it, which makes that link.
- A new README: a states table, an animated "How it works", a clearer privacy table.
- A redrawn icon with clean, see-through corners.

## 1.0.0

First public version, named **session-radar** (it was session-board while private).
Rebuilt so each session reports its own status.

- Works in terminal Claude Code and the desktop app, not only the Mac desktop app.
- Sees a session waiting at a permission prompt or a question.
- Reads no transcripts and no application files. Runs no program.
- New layout: sessions that need you are boxed and on top, the rest are quiet lines.
- A line under the prompt and a short notice when another session starts waiting.
- "Not responding" for a session that went silent while working.
- Options for step names, notices, hiding quiet sessions, and an optional busy file.
- A session's status is erased 36 hours after its last activity, or at once when its
  conversation is cleared.
- A session opened in the home folder stays off every project's board, and sees no
  project's sessions.
- A permission prompt stays marked until its own call is answered, even while
  subagents' calls finish beside it. Several prompts at once each keep their mark.
- One row per session, even if two events at start raced to make its record.
- `/sessions` always shows a fresh board.
- Steps into no tool call but the task-list and question tools, so moving a running
  command to the background and live tool output keep working.
- A prompt is taken from Claude Code's permission request itself, so another plugin
  asking about a tool, or a mode that answers by itself, never shows as one.
- Task steps survive the desktop app starting a session's process again each turn;
  a subagent's own task list no longer replaces the session's.
- A session restarted mid-turn keeps showing what it was doing.
- A terminal closed at a prompt leaves "Needs you" a minute later.
- A folder holding several projects (such as ~/Documents) is not treated as one.
- Scripted runs (-p, the SDK) show as closed when they end.
- The resume command uses the id Claude Code gives for resuming, and is checked
  before it is copied.
- A terminal window closed without `/exit` shows as closed, with its resume command,
  a minute after its last heartbeat.
- Folders match in any letter case on macOS and Windows. Linked folders can name a
  project by its full path.
- A hide window longer than a week is honoured.
- Declares `engines["claude-code"] >=2.1.331`, so an older Claude Code skips it
  instead of failing to load it.

Gone from 0.2.0: sessions from before the install, and click-to-open.

## 0.2.0

Private. Folded repeat scheduled runs, kept one shared cache, matched whole folders.

## 0.1.0

Private. Mac desktop app only; read transcripts and the app's session records.

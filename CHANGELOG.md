# Changelog

## 1.0.0

First public version. Rebuilt so each session reports its own status.

- Works in the terminal, the desktop app and VS Code, not only the Mac desktop app.
- Sees a session waiting at a permission prompt or a question.
- Reads no transcripts and no application files. Runs no program.
- New layout: sessions that need you are boxed and on top, the rest are quiet lines.
- A line under the prompt and a short notice when another session starts waiting.
- "Not responding" for a session that went silent while working.
- Options for step names, notices, hiding quiet sessions, and an optional busy file.
- A session's status is erased 36 hours after its last activity, or at once when its
  conversation is cleared.

Gone from 0.2.0: sessions from before the install, and click-to-open.

## 0.2.0

Private. Folded repeat scheduled runs, kept one shared cache, matched whole folders.

## 0.1.0

Private. Mac desktop app only; read transcripts and the app's session records.

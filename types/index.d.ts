/** What one session writes about itself: the whole of its status file. */
export type Rec = {
  v: 1
  id: string
  /** The project folder the session runs in, a worktree path trimmed to its repository. */
  root: string
  /** Left out while an organisation's data rule is in force. */
  title?: string
  state: 'working' | 'idle' | 'needs-you' | 'closed'
  /** Why it needs the person: the kind, and the tool's name. Never the tool's input. */
  needs?: { kind: 'permission' | 'question'; tool?: string }
  steps?: { done: number; total: number; label?: string }
  /** The worktree the session runs in, when it runs in one: a name for it when it has no title. */
  worktree?: string
  /** Where the session draws: `terminal`, `desktop`, `vscode`. */
  surface?: string
  /** The desktop app's own id for the session (local_…), when it runs there: what opens it. */
  app?: string
  /** A run a schedule started, not a person. */
  scheduled?: boolean
  /** What `claude --resume` takes, once the session has ended. */
  resume?: string
  startedAt: number
  activityAt: number
}

export type RowState = 'needs-you' | 'working' | 'silent' | 'idle' | 'closed' | 'stopped'

export type BoardRow = {
  id: string
  title: string
  state: RowState
  /** "Permission for Bash", "Has a question for you". */
  needs?: string
  done: number
  total: number
  label?: string
  at: number
  /** Set on the latest run of a scheduled job: how many runs it stands for. */
  runs?: number
  isMe?: boolean
  resume?: string
  /** A link that opens the session in the desktop app. */
  open?: string
}

export type Board = {
  rows: BoardRow[]
  hidden: number
  /** Sessions of this project the board knows, before any cap. */
  known: number
  busy?: { text: string; since: number }
  updatedAt: number
  error?: string
}

declare module 'claude-code' {
  interface PluginState {
    'session-radar': { board: Shaped<Board> }
  }
}

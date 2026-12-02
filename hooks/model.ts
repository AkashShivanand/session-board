// The board's logic, with no engine calls: what a task-list tool call does to
// the steps, which sessions belong to a project, and how records become rows.
import type { Board, BoardRow, Rec, RowState } from '../types'

/** A session rewrites its file this often; the file's modified time is its heartbeat. */
export const BEAT_MS = 20_000
/** Working, with no heartbeat for this long: shown as not responding. */
export const SILENT_MS = 60_000
/** No heartbeat for this long: shown as stopped. */
export const STOPPED_MS = 600_000
/** A file untouched this long may be taken over by a new session. */
export const FREE_MS = 7 * 86_400_000
export const MAX_ROWS = 14
const TEXT_MAX = 80

export type Item = { content: string; status: string }
export type Found = { name: string; mtime: number; rec: Rec }

const cut = (text: unknown) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX)
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((i): i is Record<string, unknown> => typeof i === 'object' && i !== null) : []

/**
 * What a task-list tool call makes of the steps, or undefined when the tool
 * is not one. Each surface has its own tool; all read the call's own input.
 */
export function applyTaskTool(items: readonly Item[], tool: string, input: Record<string, unknown>): Item[] | undefined {
  if (tool === 'TodoWrite') {
    return list(input.todos).map(t => ({ content: cut(t.content), status: String(t.status ?? 'pending') }))
  }
  if (tool === 'TaskCreate') return [...items, { content: cut(input.subject), status: 'pending' }]
  if (tool === 'TaskUpdate') {
    const at = Number(input.taskId) - 1
    const status = typeof input.status === 'string' ? input.status : undefined
    if (!status || !items[at]) return undefined
    return items.map((item, i) => (i === at ? { ...item, status } : item))
  }
  if (tool.endsWith('update_plan')) {
    if (Array.isArray(input.items)) {
      return list(input.items).map(i => ({ content: cut(i.content), status: String(i.status ?? 'pending') }))
    }
    const next = items.map(i => ({ ...i }))
    if (input.advance) {
      const current = next.find(i => i.status === 'in_progress')
      if (current) current.status = 'completed'
      const pending = next.find(i => i.status === 'pending')
      if (pending) pending.status = 'in_progress'
    }
    for (const n of Array.isArray(input.done) ? input.done : []) {
      const item = typeof n === 'number' ? next[n - 1] : undefined
      if (item) item.status = 'completed'
    }
    const start = typeof input.start === 'number' ? next[input.start - 1] : undefined
    if (start) start.status = 'in_progress'
    return next
  }
  if (tool.endsWith('turn__wrap_up')) return items.map(i => ({ ...i, status: 'completed' }))
  return undefined
}

/**
 * The steps again from what a record kept, after the process restarted (the
 * desktop app starts one per turn). Only the current step's name was kept, so
 * the others come back nameless: enough to count and to advance.
 */
export function itemsFromSteps(steps: Rec['steps']): Item[] {
  if (!steps) return []
  return Array.from({ length: steps.total }, (_, i) => ({
    content: i === steps.done ? steps.label ?? '' : '',
    status: i < steps.done ? 'completed' : i === steps.done ? 'in_progress' : 'pending',
  }))
}

export function stepsOf(items: readonly Item[], withLabel: boolean): Rec['steps'] {
  const live = items.filter(i => i.status !== 'deleted')
  if (live.length === 0) return undefined
  const label = withLabel ? live.find(i => i.status === 'in_progress')?.content : undefined
  return { done: live.filter(i => i.status === 'completed').length, total: live.length, ...(label ? { label } : {}) }
}

/** The worktree a session path runs in, if any. */
export function worktreeOf(root: string): string | undefined {
  return /[\\/]\.claude[\\/]worktrees[\\/]([^\\/]+)/.exec(root)?.[1]
}

/** A project folder: a worktree path trimmed to its repository, no trailing slash. */
export function trimRoot(root: string): string {
  return root.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, '').replace(/[\\/]+$/, '')
}

const inside = (path: string, folder: string) =>
  path === folder || path.startsWith(`${folder}/`) || path.startsWith(`${folder}\\`)

/** macOS and Windows treat "Work" and "work" as one folder; Linux does not. */
const fold = (path: string, home: string) =>
  (/^\/Users\/|^[A-Za-z]:/.test(home) ? path.toLowerCase() : path).replace(/\\/g, '/')

/**
 * The home folder, the folders above it and a drive's top: a session opened
 * there belongs to no one project, so it is matched only by its exact folder.
 */
const isBroad = (folder: string, home: string) =>
  /^([A-Za-z]:)?[\\/]*$/.test(folder) || (home !== '' && inside(home, folder))

/**
 * Same project: one folder is the other, or lies inside a folder linked to it,
 * or one lies inside the other and the outer one is a repository (it holds
 * .git). A plain folder such as ~/Documents holds many projects, not one; the
 * home folder and those above it never contain a project.
 */
export function belongs(theirs: string, mine: string, linked: readonly string[], home = '', repos?: ReadonlySet<string>): boolean {
  const [t, m, h] = [theirs, mine, home].map(p => fold(p, home)) as [string, string, string]
  if (t === m) return true
  const isProject = (folder: string) => !isBroad(folder, h) && (!repos || repos.has(folder))
  return (inside(t, m) && isProject(m))
    || (inside(m, t) && isProject(t))
    || linked.some(folder => inside(t, fold(folder, home)))
}

/** A folder as the board compares it: one spelling for one folder. */
export const folded = fold

/**
 * The folders whose being a repository decides what joins this board: this one
 * and those holding it, as written (to look in) and as compared.
 */
export function containers(found: readonly Found[], mine: string, home: string): { path: string; key: string }[] {
  const m = fold(mine, home)
  const h = fold(home, home)
  const out = new Map<string, string>([[m, mine]])
  for (const f of found) {
    const t = fold(f.rec.root, home)
    if (t !== m && inside(m, t)) out.set(t, f.rec.root)
  }
  return [...out].filter(([key]) => !isBroad(key, h)).map(([key, path]) => ({ path, key }))
}

const expand = (path: string, home: string) => trimRoot(path.replace(/^~(?=$|[\\/])/, home))

/**
 * "project=folder, project=folder": the folders linked to this project. The
 * project is named by its folder's name, or by its whole path (or ~/path) when
 * two projects share a name.
 */
export function linkedTo(root: string, pairs: string, home: string): string[] {
  const name = fold(root.split(/[\\/]/).pop() ?? '', home)
  const full = fold(root, home)
  const isThis = (key: string) =>
    /[\\/]/.test(key) ? fold(expand(key, home), home) === full : fold(key, home) === name
  return pairs
    .split(',')
    .map(pair => pair.split('=').map(part => part.trim()))
    .filter(pair => pair.length === 2 && pair[0] && pair[1] && isThis(pair[0]))
    .map(pair => expand(String(pair[1]), home))
}

export function parseRec(text: string): Rec | null {
  try {
    const r = JSON.parse(text) as Partial<Rec> | null
    if (!r || r.v !== 1 || typeof r.id !== 'string' || typeof r.root !== 'string' || typeof r.state !== 'string') return null
    return r as Rec
  } catch {
    return null
  }
}

const RANK: Record<RowState, number> = { 'needs-you': 0, working: 1, silent: 1, idle: 2, closed: 3, stopped: 3 }
export const isQuiet = (s: RowState) => RANK[s] >= 2

/** 01:10, in the reader's own time zone. */
const clock = (at: number) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * What to call a session. Most have no title: then its worktree, and failing
 * that when it started, which is all that tells two sessions of a project apart
 * without keeping anything the person typed.
 */
/**
 * The desktop app's link to a session, from its own id for it. The id comes
 * from a file, so only the app's plain form (local_ and an id) makes a link.
 */
export function openLink(app: string | undefined): string | undefined {
  return app && /^local_[0-9A-Za-z-]{8,64}$/.test(app) ? `claude://claude.ai/epitaxy/${app}` : undefined
}

/**
 * The command that hands a link to the computer's own opener: macOS's `open`,
 * Windows' URL handler, or `xdg-open`. The link is one argument; no shell reads it.
 */
export function openCommand(url: string, home: string): string[] {
  if (/^\/Users\//.test(home)) return ['open', url]
  if (/^[A-Za-z]:/.test(home)) return ['rundll32', 'url.dll,FileProtocolHandler', url]
  return ['xdg-open', url]
}

export function nameOf(r: Rec): string {
  return r.title || r.worktree || (r.scheduled ? 'Scheduled run' : `Started ${clock(r.startedAt)}`)
}

function toRow(f: Found, now: number, me: string): BoardRow & { scheduled: boolean; titled: boolean } {
  const r = f.rec
  const silentFor = now - f.mtime
  // Outside a terminal the app ends a session's process between turns and
  // starts it again on the next prompt: to the person that session is idle.
  const isEnded = r.surface === 'terminal' || r.surface === 'script'
  let state: RowState = r.state === 'closed' && !isEnded ? 'idle' : r.state
  // A terminal session beats while it is open, idle or waiting. One that went
  // quiet without saying it ended had its window closed under it: it is closed.
  const isGone = r.surface === 'terminal' && (r.state === 'idle' || r.state === 'needs-you') && silentFor > SILENT_MS
  if (isGone) state = 'closed'
  // Never a confident state that may be wrong: a session that said it was busy
  // and then went quiet is not shown as busy.
  if (r.state === 'working' && silentFor > SILENT_MS) state = silentFor > STOPPED_MS ? 'stopped' : 'silent'
  else if (r.state === 'needs-you' && silentFor > STOPPED_MS) state = 'stopped'
  const needs = state !== 'needs-you' || !r.needs
    ? undefined
    : r.needs.kind === 'question' ? 'Has a question for you' : `Permission for ${r.needs.tool ?? 'a tool'}`
  return {
    id: r.id,
    title: nameOf(r),
    titled: Boolean(r.title),
    state,
    ...(needs ? { needs } : {}),
    done: r.steps?.done ?? 0,
    total: r.steps?.total ?? 0,
    ...(r.steps?.label ? { label: r.steps.label } : {}),
    at: Math.max(r.activityAt || 0, r.state === 'closed' ? f.mtime : 0) || f.mtime,
    ...(r.id === me ? { isMe: true } : {}),
    ...(openLink(r.app) ? { open: openLink(r.app) } : {}),
    ...(state === 'closed' && (r.resume || isGone) ? { resume: r.resume ?? r.id } : {}),
    scheduled: r.scheduled === true,
  }
}

export type BuildInput = {
  now: number
  root: string
  linked: readonly string[]
  me: string
  hideMs: number
  home?: string
  /** Folders known to be repositories, folded; absent: every folder counts as one. */
  repos?: ReadonlySet<string>
}

/** The rows of one project, ordered and folded, and how many of them need the person. */
export function build(found: readonly Found[], ctx: BuildInput): { board: Omit<Board, 'busy' | 'error'>; needing: BoardRow[] } {
  // One row per session: if a session's record is in two files, the newer one counts.
  const newest = new Map<string, Found>()
  for (const f of found) {
    const seen = newest.get(f.rec.id)
    if (!seen || f.mtime > seen.mtime) newest.set(f.rec.id, f)
  }
  const drafts = [...newest.values()]
    .filter(f => belongs(f.rec.root, ctx.root, ctx.linked, ctx.home, ctx.repos) && ctx.now - f.mtime <= ctx.hideMs)
    .map(f => toRow(f, ctx.now, ctx.me))

  // A scheduled job's runs take one row, the latest. A run that needs the person keeps its own.
  const latest = new Map<string, (typeof drafts)[number]>()
  const count = new Map<string, number>()
  for (const d of drafts) {
    if (!d.scheduled) continue
    count.set(d.title, (count.get(d.title) ?? 0) + 1)
    const top = latest.get(d.title)
    if (!top || d.at > top.at) latest.set(d.title, d)
  }
  const live = new Set(drafts.filter(d => d.titled && (!isQuiet(d.state) || d.state === 'idle')).map(d => d.title))
  const rows: BoardRow[] = []
  for (const d of drafts) {
    const isLatest = d.scheduled && latest.get(d.title) === d
    if (d.scheduled && !isLatest && d.state !== 'needs-you') continue
    // A resumed session starts a new record; its ended one would show twice.
    if (!d.scheduled && d.titled && (d.state === 'closed' || d.state === 'stopped') && live.has(d.title)) continue
    const { scheduled, titled, ...row } = d
    const runs = isLatest ? count.get(d.title) ?? 1 : 1
    rows.push(runs > 1 ? { ...row, runs } : row)
  }
  rows.sort((a, b) => RANK[a.state] - RANK[b.state] || b.at - a.at)
  return {
    board: { rows: rows.slice(0, MAX_ROWS), hidden: Math.max(0, rows.length - MAX_ROWS), known: rows.length, updatedAt: ctx.now },
    needing: rows.filter(r => r.state === 'needs-you'),
  }
}

/** A short age for the right-hand column: now, 4m, 2h, 3d. */
export function ago(at: number, now: number): string {
  const m = Math.max(0, Math.round((now - at) / 60_000))
  if (m < 1) return 'now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`
}

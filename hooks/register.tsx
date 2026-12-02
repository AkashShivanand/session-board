// session-radar: see which of your Claude sessions need you.
//
// Every session keeps one small status file about itself in the plugin's own
// data folder, changed as documented events fire. The pane reads those files.
// It reads no transcript, sends nothing, starts no program, and every hook
// passes its event on untouched.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, PluginOptions, Register } from 'claude-code'

import type { Board, BoardRow, Rec } from '../types'
import {
  BEAT_MS, FREE_MS, SILENT_MS, ago, applyTaskTool, build, containers, isQuiet, itemsFromSteps, linkedTo, openCommand, parseRec,
  stepsOf, trimRoot, worktreeOf,
} from './model'
import type { Found, Item } from './model'

const PANE = 'session-radar'
const TITLE = 'Sessions'
const HIDDEN = 'pane-closed'
const POLL_MS = 5_000
/** With the pane closed the board is still read, for the status line and the toast, but less often. */
const BACKGROUND_EVERY = 3
const QUESTION_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode'])
/**
 * The only calls this plugin stands in. A hook on a tool's call turns off what
 * carries its output past the hook (moving a running command to the
 * background, an MCP server's live output), so the plugin hooks the task-list
 * and question tools, which have none of that, and nothing else.
 */
const WATCHED = ['TodoWrite', 'TaskCreate', 'TaskUpdate', 'AskUserQuestion', 'ExitPlanMode', /update_plan$/, /turn__wrap_up$/] as const
/** Tools whose start says at once that their prompt was answered: none streams or moves to the background. */
const PROMPTED = ['Write', 'Edit', 'NotebookEdit', 'WebFetch', 'WebSearch'] as const
/** A question tool also passes the permission check as an "ask": it is still a question. */
const needsFor = (tool: string): NonNullable<Rec['needs']> => ({ kind: QUESTION_TOOLS.has(tool) ? 'question' : 'permission', tool })

const board = atom({ plugin: 'session-radar', key: 'board' } as const,
  { rows: [], hidden: 0, known: 0, updatedAt: 0 } as Board,
  { shape: 'board-2' })

type Config = {
  stepNames: boolean
  hideMs: number
  notify: boolean
  statusLine: boolean
  busyFile: string
  busyLabel: string
  linked: string
}

function readConfig(o: PluginOptions): Config {
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const hours = typeof o.hideAfterHours === 'number' && o.hideAfterHours > 0 ? Math.min(o.hideAfterHours, 720) : 36
  return {
    stepNames: o.showStepNames !== false,
    hideMs: hours * 3_600_000,
    notify: o.notify !== false,
    statusLine: o.statusLine !== false,
    busyFile: text(o.busyFile),
    busyLabel: text(o.busyLabel) || 'Busy',
    linked: text(o.linkedFolders),
  }
}

type Cancel = { cancel: () => void }
type Me = { id: string; file: string; rec: Rec; items: Item[]; isTurnRunning: boolean }

let config: Config = readConfig({})
let dir: string | undefined
let home = ''
/** The desktop app's id for this session (local_…), when the app runs it. */
let appId: string | undefined
let me: Me | undefined
/** Where this process draws: kept for the records made after a /clear, when no session.start fires. */
let surface = 'app'
/** Which folders are repositories, asked once each. */
const repoCache = new Map<string, boolean>()
/** This session's writes, one after another, so an older write never lands after a newer one. */
let writes: Promise<void> = Promise.resolve()
let beat: Cancel | undefined
let poll: Cancel | undefined
/** This session's record while it is being made: events that arrive together share one. */
let claiming: Promise<Me> | undefined
let reading: Promise<void> | undefined
let queued: Promise<void> | undefined
let tick = 0
/** Sessions already known to need the person, so a toast is raised once. Undefined until the first read. */
let toldAbout: Set<string> | undefined
const cache = new Map<string, { mtime: number; rec: Rec | null }>()

/** A status board must never disturb the session it watches: its own failures stop here. */
async function quiet(work: () => Promise<void>): Promise<void> {
  try {
    await work()
  } catch {
    // nothing to do: the next event or heartbeat tries again
  }
}

async function folder($: EngineInterface): Promise<string> {
  if (dir) return dir
  const env = await $.process.hookEnv()
  const data = env.CLAUDE_PLUGIN_DATA
  if (!data) throw new Error('no data folder')
  // The hook environment names the session and the plugin, not the person's home.
  home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || ''
  appId = (await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')) || undefined
  dir = `${data}/sessions`
  return dir
}

/** Every status file in the folder that holds a record, read again only when it changed. */
async function snapshot($: EngineInterface): Promise<{ found: Found[]; free: string[] }> {
  const where = await folder($)
  const entries = (await $.fs.exists(where)) ? await $.fs.list(where) : []
  const now = Date.now()
  const found: Found[] = []
  const free: string[] = []
  const names = new Set<string>()
  for (const entry of entries) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue
    names.add(entry.name)
    // Nothing is kept about a session once it has left the board: its file is
    // emptied. (A file cannot be deleted; an empty one is taken over later.)
    if (entry.size > 0 && now - entry.mtimeMs > config.hideMs) {
      await $.fs.write(`${where}/${entry.name}`, '')
      free.push(entry.name)
      cache.delete(entry.name)
      continue
    }
    if (entry.size === 0 || now - entry.mtimeMs > Math.max(FREE_MS, config.hideMs)) {
      free.push(entry.name)
      cache.delete(entry.name)
      continue
    }
    let hit = cache.get(entry.name)
    if (!hit || hit.mtime !== entry.mtimeMs) {
      hit = { mtime: entry.mtimeMs, rec: parseRec(await $.fs.read(`${where}/${entry.name}`)) }
      // A file read while it was being written is read again next time.
      if (hit.rec) cache.set(entry.name, hit)
    }
    if (hit.rec) found.push({ name: entry.name, mtime: entry.mtimeMs, rec: hit.rec })
  }
  for (const name of cache.keys()) if (!names.has(name)) cache.delete(name)
  return { found, free }
}

/**
 * This session's record, made on first use. Files cannot be deleted, so a new
 * session takes over one left empty or long unused, and the folder stays small.
 */
async function mine($: EngineInterface): Promise<Me> {
  const id = await $.session.id()
  if (me && me.id === id) return me
  const pending = claiming && (await claiming)
  if (pending && pending.id === id) return pending
  claiming = claim($, id)
  try {
    return await claiming
  } finally {
    claiming = undefined
  }
}

async function claim($: EngineInterface, id: string): Promise<Me> {
  const { found, free } = await snapshot($)
  const earlier = found.find(f => f.rec.id === id)
  const now = Date.now()
  const file = earlier?.name
    ?? free[Math.floor(Math.random() * free.length)]
    ?? `${id.replace(/[^A-Za-z0-9_-]/g, '-')}.json`
  const root = await $.session.root()
  const worktree = worktreeOf(root)
  // The process may have started again mid-turn (a reload, a respawn): a
  // record written moments ago still tells what the session is doing.
  const isFresh = earlier !== undefined && now - earlier.mtime < SILENT_MS
  const state: Rec['state'] = earlier && isFresh && earlier.rec.state !== 'closed' ? earlier.rec.state : 'idle'
  const rec: Rec = earlier
    ? { ...earlier.rec, state }
    : { v: 1, id, root: trimRoot(root), state: 'idle', startedAt: now, activityAt: now }
  if (state !== 'needs-you') delete rec.needs
  delete rec.resume
  rec.surface = surface
  if (appId) rec.app = appId
  else delete rec.app
  if (worktree) rec.worktree = worktree
  me = { id, file, rec, items: itemsFromSteps(earlier?.rec.steps), isTurnRunning: state === 'working' || state === 'needs-you' }
  return me
}

/** Under an organisation's data rule, or while the rule is not yet known, no text from the conversation is kept. */
async function isRestricted($: EngineInterface): Promise<boolean> {
  const { dataRules } = await $.session.info()
  return dataRules === undefined || dataRules.length > 0
}

function write($: EngineInterface, path: string, text: string): Promise<void> {
  const next = writes.then(() => $.fs.write(path, text))
  writes = next.catch(() => undefined)
  return next
}

async function save($: EngineInterface, m: Me, isActivity = true): Promise<void> {
  if (isActivity) m.rec.activityAt = Date.now()
  const restricted = await isRestricted($)
  const { title, steps: _, ...rest } = m.rec
  const steps = stepsOf(m.items, config.stepNames && !restricted)
  const out: Rec = { ...rest, ...(title && !restricted ? { title } : {}), ...(steps ? { steps } : {}) }
  const path = `${await folder($)}/${m.file}`
  // A record let go (its conversation cleared) is never written again.
  if (m !== me) return
  await write($, path, JSON.stringify(out))
}

async function setState($: EngineInterface, state: Rec['state'], needs?: Rec['needs']): Promise<void> {
  const m = await mine($)
  if (m.rec.state === state && m.rec.needs?.kind === needs?.kind && m.rec.needs?.tool === needs?.tool) return
  m.rec.state = state
  if (needs) m.rec.needs = needs
  else delete m.rec.needs
  await save($, m)
}

/**
 * Calls waiting on the person, each kept until its own call ends: a call that
 * finishes beside it (a subagent's, say) does not clear the mark. Keyed by
 * tool use id, or by tool name where the event carries none. `isPrompted`: the
 * permission prompt for it is up (a question's call opens its ask before that).
 */
type Ask = { tool: string; needs: NonNullable<Rec['needs']>; isPrompted: boolean; agent?: string }
const asks = new Map<string, Ask>()
let askCount = 0
const NAMED = 'tool:'

/**
 * The open ask a call's event is about: its own id, else one recorded by tool
 * name alone in the same loop (the main one, or the same subagent's).
 */
function askOf(tool: string, id?: string, agent?: string): string | undefined {
  if (id && asks.has(id)) return id
  for (const [key, a] of asks) {
    if (a.tool === tool && a.agent === agent && (!id || key.startsWith(NAMED))) return key
  }
  return undefined
}

function openAsk(tool: string, id?: string, agent?: string): Ask {
  const key = (id && asks.has(id) ? id : undefined) ?? id ?? `${NAMED}${tool}:${(askCount += 1)}`
  const ask = asks.get(key) ?? { tool, needs: needsFor(tool), isPrompted: false, ...(agent ? { agent } : {}) }
  asks.set(key, ask)
  return ask
}

/** The mark follows what is still open: the first ask, or what the session was doing. */
async function showAsks($: EngineInterface): Promise<void> {
  const open = [...asks.values()][0]
  if (open) await setState($, 'needs-you', open.needs)
  else if (me?.rec.state === 'needs-you') await setState($, me.isTurnRunning ? 'working' : 'idle')
}

/** A call is over or running: whatever it asked has been answered. */
async function endAsk($: EngineInterface, tool: string, id?: string, agent?: string): Promise<void> {
  const key = askOf(tool, id, agent)
  if (key) asks.delete(key)
  await showAsks($)
}

/** Drop the asks of the main loop, or of every loop: a background subagent's prompt can outlast the turn. */
function dropAsks(isAll = true): void {
  for (const [key, a] of asks) {
    if (isAll || !a.agent) asks.delete(key)
  }
}

/** Which of the folders that decide this board are repositories, asked once each. */
async function repos($: EngineInterface, found: Found[], root: string): Promise<Set<string>> {
  const out = new Set<string>()
  for (const { path, key } of containers(found, root, home)) {
    let isRepo = repoCache.get(key)
    if (isRepo === undefined) {
      isRepo = await $.fs.exists(`${path}/.git`)
      repoCache.set(key, isRepo)
    }
    if (isRepo) out.add(key)
  }
  return out
}

async function heartbeat($: EngineInterface): Promise<void> {
  const m = await mine($)
  // Two sessions that started in the same instant may have taken the same
  // spare file. Whoever finds the other's record there moves to a file of its own.
  const where = `${await folder($)}/${m.file}`
  const there = (await $.fs.exists(where)) ? parseRec(await $.fs.read(where)) : null
  if (there && there.id !== m.id) m.file = `${m.id.replace(/[^A-Za-z0-9_-]/g, '-')}.json`
  await save($, m, false)
}

async function busyFile($: EngineInterface): Promise<Board['busy']> {
  if (!config.busyFile) return undefined
  const path = config.busyFile.replace(/^~(?=$|[\\/])/, home)
  if (!(await $.fs.exists(path))) return undefined
  const text = (await $.fs.read(path)).trim().slice(0, 200)
  return { text, since: (await $.fs.stat(path)).mtimeMs }
}

/**
 * One read at a time. A caller that arrives during a read gets a fresh one
 * after it, shared with everyone else who arrives meanwhile: never a stale board.
 */
function refresh($: EngineInterface): Promise<void> {
  queued ??= (reading ?? Promise.resolve()).then(() => {
    queued = undefined
    reading = readBoard($).finally(() => {
      reading = undefined
    })
    return reading
  })
  return queued
}

async function readBoard($: EngineInterface): Promise<void> {
  try {
    const { found } = await snapshot($)
    const root = trimRoot(await $.session.root())
    const id = await $.session.id()
    // A record of this session left in a second file, by two events racing at start: empty it.
    for (const f of found) {
      if (me && f.rec.id === me.id && f.name !== me.file) await write($, `${await folder($)}/${f.name}`, '')
    }
    const { board: next, needing } = build(found.filter(f => !me || f.rec.id !== me.id || f.name === me.file), {
      now: Date.now(), root, linked: linkedTo(root, config.linked, home), me: id, hideMs: config.hideMs, home,
      repos: await repos($, found, root),
    })
    const busy = await busyFile($)
    await update($, board, () => ({ ...next, ...(busy ? { busy } : {}) }))

    const others = needing.filter(r => !r.isMe)
    if (config.statusLine) {
      $.ui.status(others.length === 0 ? undefined
        : others.length === 1 ? `1 other session needs you: ${short(others[0]?.title ?? '')}`
        : `${others.length} other sessions need you`)
    }
    if (config.notify && toldAbout) {
      for (const r of others) if (!toldAbout.has(r.id)) $.ui.toast(`${r.title} needs you: ${r.needs ?? 'waiting'}`)
    }
    toldAbout = new Set(others.map(r => r.id))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await update($, board, b => ({ ...b, error: message.slice(0, 200) }))
  }
}

/** Short enough for the line under the prompt. */
const short = (text: string) => (text.length > 40 ? `${text.slice(0, 39)}…` : text)

function stepLine(r: BoardRow): string | undefined {
  if (r.total === 0) return undefined
  if (r.done >= r.total) return r.total === 1 ? 'Step done' : `All ${r.total} steps done`
  return r.label ? `Step ${r.done + 1} of ${r.total} · ${r.label}` : `${r.done} of ${r.total} steps done`
}

export const register: Register = (on, options) => {
  config = readConfig(options)

  on('session.start', async ($, e, next) => {
    await quiet(async () => {
      // A terminal session that ends has been closed by the person; so has a
      // scripted run (-p, the SDK). In the apps the host ends the process
      // between turns, and the session lives on.
      const isScript = !e.surface && (await $.env.get('CLAUDE_CODE_ENTRYPOINT'))?.startsWith('sdk') === true
      surface = e.surface ?? (isScript ? 'script' : 'app')
      const m = await mine($)
      m.rec.surface = surface
      await save($, m)
      beat?.cancel()
      beat = $.clock.every(BEAT_MS, () => quiet(() => heartbeat($)))
      poll?.cancel()
      poll = $.clock.every(POLL_MS, () => quiet(async () => {
        tick += 1
        const isOnScreen = (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced)
        if (isOnScreen || ((config.notify || config.statusLine) && tick % BACKGROUND_EVERY === 0)) await refresh($)
      }))
      if ((await $.store.get(HIDDEN)) !== true) void $.ui.open({ id: PANE, title: TITLE })
      void refresh($)
    })
    // Last, and on its own: a command that cannot be registered must not stop the rest.
    await quiet(async () => {
      await $.command.register({ name: 'sessions', description: 'Show which sessions of this project need you, are working, or are idle' })
    })
    return next(e)
  })

  on('classic.SessionStart', async ($, e, next) => {
    await quiet(async () => {
      if (!e.session_title) return
      const m = await mine($)
      m.rec.title = e.session_title.slice(0, 80)
      await save($, m, false)
    })
    return next(e)
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    await quiet(async () => {
      const m = await mine($)
      // A schedule's own run starts with a scheduled prompt; a session that
      // already had a title and later loops on a timer is not a scheduled job.
      const isScheduled = e.source === 'schedule_wakeup' && !m.rec.title
      const title = e.session_title?.slice(0, 80)
      if ((!title || title === m.rec.title) && (!isScheduled || m.rec.scheduled)) return
      if (title) m.rec.title = title
      if (isScheduled) m.rec.scheduled = true
      await save($, m, false)
    })
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (!('agentId' in e && e.agentId)) {
      await quiet(async () => {
        ;(await mine($)).isTurnRunning = true
        await setState($, 'working')
      })
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (!e.agentId) {
      await quiet(async () => {
        dropAsks(false)
        ;(await mine($)).isTurnRunning = false
        await setState($, 'idle')
      })
    }
    return next(e)
  })

  // The prompt itself: the engine is asking the person about a call. It names
  // the tool but not the call; a question's call already opened its ask.
  on('classic.PermissionRequest', async ($, e, next) => {
    await quiet(async () => {
      const waiting = [...asks.values()].find(a => a.tool === e.tool_name && a.agent === e.agent_id && !a.isPrompted)
      const ask = waiting ?? openAsk(e.tool_name, undefined, e.agent_id)
      ask.isPrompted = true
      await showAsks($)
    })
    return next(e)
  })

  // The tool is running: whatever it asked has been answered. Only for tools
  // that neither stream nor move to the background (see PROMPTED).
  on('tool.run', { tool: PROMPTED }, async ($, e, next) => {
    await quiet(() => endAsk($, e.tool, e.tool_use_id, e.agentId))
    return next(e)
  })

  // Every other call is over when the engine reports it done, failed or
  // refused: these only watch, and change nothing about the call.
  on('classic.PostToolUse', async ($, e, next) => {
    await quiet(() => endAsk($, e.tool_name, e.tool_use_id, e.agent_id))
    return next(e)
  })
  on('classic.PostToolUseFailure', async ($, e, next) => {
    await quiet(() => endAsk($, e.tool_name, e.tool_use_id, e.agent_id))
    return next(e)
  })
  on('classic.PermissionDenied', async ($, e, next) => {
    await quiet(() => endAsk($, e.tool_name, e.tool_use_id, e.agent_id))
    return next(e)
  })

  on('tool.call', { tool: WATCHED }, async ($, e, next) => {
    if (QUESTION_TOOLS.has(e.tool)) {
      await quiet(async () => {
        openAsk(e.tool, e.tool_use_id, e.agentId)
        await showAsks($)
      })
    }
    try {
      return await next(e)
    } finally {
      await quiet(async () => {
        await endAsk($, e.tool, e.tool_use_id, e.agentId)
        // A subagent's task list is its own, not the session's.
        if (e.agentId) return
        const m = await mine($)
        const raw = e as unknown as Record<string, unknown>
        const input = (typeof raw.input === 'object' && raw.input !== null ? raw.input : raw) as Record<string, unknown>
        const items = applyTaskTool(m.items, e.tool, input)
        if (items) {
          m.items = items
          await save($, m)
        }
      })
    }
  })

  on('session.end', async ($, e, next) => {
    await quiet(async () => {
      dropAsks()
      if (!me) return
      if (e.reason === 'clear') {
        // The conversation is gone and the process goes on under a new id:
        // free the file, and the next event makes a fresh record.
        const file = me.file
        me = undefined
        await write($, `${await folder($)}/${file}`, '')
        return
      }
      me.rec.state = 'closed'
      delete me.rec.needs
      me.rec.resume = e.resume?.id ?? e.sessionId
      await save($, me, false)
    })
    return next(e)
  })

  on('ui.close', async ($, e, next) => {
    // Closed by hand: stay closed in new sessions until /sessions opens it.
    if (e.id === PANE && e.origin.kind === 'person') await quiet(() => $.store.set(HIDDEN, true))
    return next(e)
  })

  on('command.run', { command: 'sessions' }, async $ => {
    await $.store.set(HIDDEN, false)
    await $.ui.open({ id: PANE, title: TITLE })
    await refresh($)
    return { text: 'Sessions pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Link } = $.ui.resolve(e)
    const b = await read($, board)
    const now = Date.now()
    const needing = b.rows.filter(r => r.state === 'needs-you')
    const active = b.rows.filter(r => r.state === 'working' || r.state === 'silent')
    const rest = b.rows.filter(r => isQuiet(r.state))
    const here = (r: BoardRow) => (r.isMe ? <Text dimColor> · here</Text> : null)
    // A session the desktop app runs opens from its name. In a terminal the name
    // is a link. Elsewhere it is a button that hands the app's link to the
    // computer's opener, because the desktop pane may link to https: alone.
    const isTerminal = e.surface === 'terminal'
    const canOpen = (r: BoardRow) => Boolean(r.open) && !r.isMe
    const openApp = (r: BoardRow) => async () => {
      if (!r.open) return
      try {
        const { exitCode } = await $.process.run(openCommand(r.open, home))
        if (exitCode !== 0) $.ui.toast(`Couldn't open ${r.title}. Find it in the sidebar.`)
      } catch {
        $.ui.toast(`Couldn't open ${r.title}. Find it in the sidebar.`)
      }
    }
    const title = (r: BoardRow, isBold = true) => {
      const text = isBold ? <Text bold>{r.title}</Text> : r.title
      return isTerminal && canOpen(r) && r.open ? <Link href={r.open}>{text}</Link> : text
    }
    /** The name line: a button that opens the session where a link cannot, else plain text. */
    const nameLine = (r: BoardRow, lead: ReturnType<typeof Text> | null, text: ReturnType<typeof Text>) =>
      !isTerminal && canOpen(r)
        ? <Button key={`open-${r.id}`} plain label={`Open ${r.title}`} onPress={openApp(r)}>{lead}{text}<Text dimColor> ↗</Text></Button>
        : <Text>{lead}{text}{here(r)}</Text>
    const copy = (r: BoardRow) => async (press: { surface: Parameters<typeof $.ui.copy>[0]['surface'] }) => {
      // The id comes from a file: only a plain id goes into a shell command.
      if (!/^[\w-]+$/.test(r.resume ?? '')) return
      const done = await $.ui.copy({ text: `claude --resume ${r.resume}`, surface: press.surface })
      $.ui.toast(done.isCopied ? 'Resume command copied' : `claude --resume ${r.resume}`)
    }

    return (
      <Box flexDirection="column" gap={1}>
        {b.error && <Text color="error">Cannot read session status: {b.error}</Text>}
        {b.busy && (
          <Box flexDirection="column">
            <Text color="warning" bold>{config.busyLabel} · {ago(b.busy.since, now)}</Text>
            {b.busy.text && <Text dimColor size="footnote">{b.busy.text}</Text>}
          </Box>
        )}

        {/* The one question the pane answers comes first, and has an answer even when it is "no". */}
        {needing.length === 0 && b.known > 0 && <Text color="success">Nothing needs you</Text>}
        {needing.length > 0 && (
          <Box flexDirection="column">
            <Text color="warning" bold>Needs you · {needing.length}</Text>
            {needing.map(r => (
              <Box key={r.id} flexDirection="column" borderStyle="round" borderColor="warning" paddingX={1}>
                <Box flexDirection="row" justifyContent="space-between" gap={1}>
                  {nameLine(r, null, <Text>{title(r)}</Text>)}
                  <Text dimColor size="footnote">{ago(r.at, now)}</Text>
                </Box>
                <Text color="warning">{r.needs ?? 'Waiting for you'}</Text>
                {stepLine(r) && <Text dimColor size="footnote">{stepLine(r)}</Text>}
              </Box>
            ))}
          </Box>
        )}

        {active.length > 0 && (
          <Box flexDirection="column">
            <Text dimColor size="footnote">Working · {active.length}</Text>
            {active.map(r => (
              <Box key={r.id} flexDirection="column">
                <Box flexDirection="row" justifyContent="space-between" gap={1}>
                  {nameLine(r,
                    <Text color={r.state === 'silent' ? 'error' : 'suggestion'}>{r.state === 'silent' ? '! ' : '◐ '}</Text>,
                    <Text>{title(r)}</Text>)}
                  <Text dimColor size="footnote">{ago(r.at, now)}</Text>
                </Box>
                {/* Indented by the box, not by spaces, so a wrapped line stays under the title. */}
                <Box marginLeft={2}>
                  {r.state === 'silent'
                    ? <Text color="error" size="footnote">Not responding</Text>
                    : stepLine(r) && <Text dimColor size="footnote">{stepLine(r)}</Text>}
                </Box>
              </Box>
            ))}
          </Box>
        )}

        {rest.length > 0 && (
          <Box flexDirection="column">
            <Text dimColor size="footnote">Quiet · {rest.length}</Text>
            {rest.map(r => {
              const isOver = r.state !== 'idle'
              const name = <Text dimColor={isOver}>{isOver ? '· ' : '○ '}{title(r, false)}{r.runs ? ` ×${r.runs}` : ''}</Text>
              return (
                <Box key={r.id} flexDirection="row" justifyContent="space-between" gap={1}>
                  {isOver && r.resume
                    ? <Button key={`resume-${r.id}`} plain onPress={copy(r)}>{name}</Button>
                    : nameLine(r, null, name)}
                  <Text dimColor size="footnote">{isOver ? `${r.state} ` : ''}{ago(r.at, now)}</Text>
                </Box>
              )
            })}
            {b.hidden > 0 && <Text dimColor size="footnote">{b.hidden} more not shown</Text>}
            {rest.some(r => r.state !== 'idle' && r.resume) && (
              <Text dimColor size="footnote">Select a closed session to copy its resume command.</Text>
            )}
          </Box>
        )}

        {/* A board with one row looks broken unless it says why. */}
        {b.known <= 1 && !b.error && (
          <Text dimColor size="footnote">
            {b.known === 0 ? 'Reading sessions…' : 'Other sessions of this project appear here once they start, or restart, with session-radar installed.'}
          </Text>
        )}
      </Box>
    )
  })
}

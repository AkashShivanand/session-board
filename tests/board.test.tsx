import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

const PANE = {
  plugin: 'session-radar',
  component: 'Pane',
  requestId: 'session-radar',
  props: {
    title: 'Sessions',
    isFocused: false,
    bodyColumns: 44,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const DATA = '/data/session-radar'
const DIR = `${DATA}/sessions`
const ROOT = '/Users/x/shop-site'
const ME = 'sess-me'
const SESSIONS = { command: 'sessions', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as const
const MIN = 60_000

type File = { text: string; mtimeMs: number }

/** The engine beneath the plugin, from memory: a file system, a clock, a store, and this session. */
function world(on: On, opts: { id?: string; root?: string; dataRules?: string[]; verdict?: 'allow' | 'ask' | 'deny'; entry?: string; app?: string } = {}) {
  const files = new Map<string, File>()
  const toasts: string[] = []
  const copied: string[] = []
  const status: (string | undefined)[] = []
  /** Every state this session ever wrote, in order: what another session could have seen. */
  const states: string[] = []
  /** What this session's record said while a call was held, as another session would read it. */
  const during: (string | undefined)[] = []
  const clock = mock.clock(on)
  mock.store(on)
  const inDir = (path: string) => [...files.keys()].filter(p => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/'))

  // As the engine gives them: the hook environment has no HOME; the process environment does.
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: DATA } }))
  on('env.get', (_, e) => ({ value: e.name === 'HOME' ? '/Users/x' : e.name === 'CLAUDE_CODE_ENTRYPOINT' ? opts.entry ?? 'cli' : e.name === 'CLAUDE_CODE_HOST_SESSION_ID' ? opts.app : undefined }))
  on('fs.exists', (_, e) => ({ value: files.has(e.path) || inDir(e.path).length > 0 }))
  on('fs.list', (_, e) => ({
    value: inDir(e.path ?? '').map(p => {
      const f = files.get(p) as File
      return { name: p.slice((e.path ?? '').length + 1), kind: 'file' as const, size: f.text.length, mtimeMs: f.mtimeMs, isLink: false }
    }),
  }))
  on('fs.read', (_, e) => ({ value: files.get(e.path)?.text ?? '' }))
  on('fs.stat', (_, e) => ({ value: { kind: 'file' as const, size: files.get(e.path)?.text.length ?? 0, mtimeMs: files.get(e.path)?.mtimeMs ?? 0, isLink: false } }))
  on('fs.write', (_, e) => {
    files.set(e.path, { text: e.text, mtimeMs: Date.now() })
    if (e.text.includes(`"id":"${opts.id ?? ME}"`)) states.push((JSON.parse(e.text) as { state: string }).state)
    return { value: undefined }
  })
  /** Every program the plugin asked to run, as its argument list. */
  const ran: string[][] = []
  on('process.run', (_, e) => {
    ran.push([...e.argv])
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.id', () => ({ value: opts.id ?? ME }))
  on('session.root', () => ({ value: opts.root ?? ROOT }))
  on('session.surfaces', () => ({ value: [] }))
  on('session.info', () => ({ value: { transcriptPath: '', dataRules: opts.dataRules ?? [] } }))
  on('command.register', () => ({ value: { command: 'sessions' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.panes', () => ({ value: [] }))
  on('ui.status', (_, e) => {
    status.push(e.text)
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.copy', (_, e) => {
    copied.push(e.text)
    return { value: { isCopied: true as const } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => {
    during.push(mine()?.needs?.kind)
    return { result: {} }
  })
  on('tool.check', () => ({ decision: opts.verdict ?? 'allow' }))
  on('tool.run', () => ({ result: {} }))
  on('tool.judge', () => ({ decision: 'allow' as const }))
  on('classic.SessionStart', () => ({}))
  on('classic.UserPromptSubmit', () => ({}))
  on('classic.PermissionRequest', () => {
    during.push(mine()?.needs?.kind)
    return {}
  })
  on('classic.PostToolUse', () => ({}))
  on('classic.PostToolUseFailure', () => ({}))
  on('classic.PermissionDenied', () => ({}))

  const mine = (id = opts.id ?? ME) => {
    for (const [path, f] of files) {
      if (f.text === '' || !path.startsWith(`${DIR}/`)) continue
      const rec = JSON.parse(f.text) as Record<string, any>
      if (rec.id === id) return rec
    }
    return undefined
  }
  /** Another session's status file, as that session would have written it. */
  const other = (id: string, rec: Record<string, unknown>, agoMs = 0) => {
    const now = Date.now()
    files.set(`${DIR}/${id}.json`, {
      text: JSON.stringify({ v: 1, id, root: ROOT, state: 'idle', startedAt: now - agoMs, activityAt: now - agoMs, ...rec }),
      mtimeMs: now - agoMs,
    })
  }
  return { files, toasts, copied, status, states, clock, mine, other, opts, during, ran }
}

const start = ($: Engine) =>
  $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

test('a session writes its own status as events fire, and never what a tool was asked to run', async ($, on) => {
  const w = world(on, { root: `${ROOT}/.claude/worktrees/fix-1` })
  await start($)
  expect(w.mine()).toMatchObject({ v: 1, id: ME, root: ROOT, state: 'idle', worktree: 'fix-1', surface: 'terminal' })

  await $.classic.SessionStart({ source: 'startup', session_title: 'Checkout flow fixes' })
  await $.turn.start({ text: 'please run the migration with the secret token', turnId: 't1' })
  expect(w.mine()).toMatchObject({ title: 'Checkout flow fixes', state: 'working' })

  await $.tool.call({ tool: 'TodoWrite', todos: [
    { content: 'Write the migration', status: 'completed', activeForm: 'Write the migration' },
    { content: 'Run the migration', status: 'in_progress', activeForm: 'Run the migration' },
    { content: 'Check the totals', status: 'pending', activeForm: 'Check the totals' },
  ] })
  expect(w.mine()?.steps).toEqual({ done: 1, total: 3, label: 'Run the migration' })

  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'psql -f drop-everything.sql' } })
  expect(w.mine()).toMatchObject({ state: 'needs-you', needs: { kind: 'permission', tool: 'Bash' } })

  // The person allowed it and the command ran: nothing waits on them now.
  await $.classic.PostToolUse({ tool_name: 'Bash', tool_input: { command: 'psql -f drop-everything.sql' }, tool_response: {}, tool_use_id: 'u1' })
  expect(w.mine()?.state).toBe('working')
  expect(w.mine()?.needs).toBeUndefined()

  await $.turn.complete({ answer: 'Done.', durationMs: 10, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(w.mine()?.state).toBe('idle')

  await $.session.end({ reason: 'other', sessionId: ME, resume: { id: 'resume-me' } })
  expect(w.mine()).toMatchObject({ state: 'closed', resume: 'resume-me' })

  const everything = [...w.files.values()].map(f => f.text).join('\n')
  expect(everything).not.toContain('drop-everything')
  expect(everything).not.toContain('secret token')
})

test('an ask the mode answers by itself never shows; a prompt shows until its call ends', async ($, on) => {
  const w = world(on, { verdict: 'ask' })
  await start($)
  await $.turn.start({ text: '', turnId: 't1' })

  // Auto mode: the engine's verdict is "ask", then the mode judges it by itself, however long that takes.
  await $.tool.check({ tool: 'Bash', input: { command: 'ls' }, tool_use_id: 'u2' })
  await $.tool.judge({ tool: 'Bash', input: { command: 'ls' }, isReadOnly: true, tool_use_id: 'u2' })
  await w.clock.advance(30_000)
  await $.classic.PostToolUse({ tool_name: 'Bash', tool_input: { command: 'ls' }, tool_response: {}, tool_use_id: 'u2' })
  expect(w.mine()?.state).toBe('working')
  expect(w.states).not.toContain('needs-you')

  // A plugin's own query of the verdict is no prompt.
  await $.tool.check({ tool: 'Bash', input: { command: 'rm -rf build' } })
  await w.clock.advance(5_000)
  expect(w.states).not.toContain('needs-you')

  await $.tool.check({ tool: 'Edit', input: {}, tool_use_id: 'e9' })
  await $.classic.PermissionRequest({ tool_name: 'Edit', tool_input: {} })
  expect(w.mine()).toMatchObject({ state: 'needs-you', needs: { kind: 'permission', tool: 'Edit' } })
  // Denied: the call ends without the tool ever running.
  await $.classic.PermissionDenied({ tool_name: 'Edit', tool_input: {}, tool_use_id: 'e9', reason: 'denied' })
  expect(w.mine()?.state).toBe('working')

  await $.tool.call({ tool: 'AskUserQuestion', questions: [], tool_use_id: 'q1' })
  expect(w.during.at(-1)).toBe('question')
  expect(w.mine()?.state).toBe('working')
})

test('the pane leads with what needs you, quiets the rest, and keeps other projects out', async ($, on) => {
  const w = world(on)
  w.other('a', { title: 'Checkout flow fixes', state: 'needs-you', needs: { kind: 'permission', tool: 'Bash' }, steps: { done: 2, total: 5, label: 'Run the migration' } }, 1 * MIN)
  w.other('b', { title: 'Website redesign', state: 'working', steps: { done: 0, total: 6, label: 'Redesign the first fold' } }, 5_000)
  w.other('c', { title: 'Image optimisation', state: 'working' }, 3 * MIN)
  w.other('d', { title: 'Old import script', state: 'working' }, 30 * MIN)
  w.other('s1', { title: 'Publish approved posts', scheduled: true }, 300 * MIN)
  w.other('s2', { title: 'Publish approved posts', scheduled: true }, 180 * MIN)
  w.other('s3', { title: 'Publish approved posts', scheduled: true }, 47 * MIN)
  w.other('e', { title: 'Hosting setup', state: 'closed', surface: 'terminal', resume: 'e' }, 5 * 60 * MIN)
  w.other('f', { title: 'Another project', root: '/Users/x/other', state: 'needs-you', needs: { kind: 'question' } })
  w.other('g', { title: 'Similar name', root: `${ROOT}-archive`, state: 'working' })
  w.other('h', { title: 'Long gone', state: 'idle' }, 40 * 60 * MIN)
  w.other('i', { state: 'closed', surface: 'desktop', resume: 'i', startedAt: new Date(2026, 10, 29, 1, 10).getTime() }, 20 * MIN)
  w.other('j', { state: 'idle', worktree: 'fix-checkout' }, 25 * MIN)

  await start($)
  await $.classic.SessionStart({ source: 'startup', session_title: 'Brand strategy' })
  await $.command.run(SESSIONS)

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
    expect(text).toContain('Needs you · 1')
    expect(text).toContain('Permission for Bash')
    expect(text).toContain('Step 3 of 5 · Run the migration')
    expect(text).toContain('Working · 2')
    expect(text).toContain('Step 1 of 6 · Redesign the first fold')
    expect(text).toContain('Not responding')
    expect(text).toContain('Publish approved posts ×3')
    expect(text).toContain('Brand strategy')
    expect(text).toContain('· here')
    expect(text).toContain('stopped')
    // No title: named by when it started, or by its worktree. Ended between turns in the app: idle, not closed.
    expect(text).toContain('○ Started 01:10')
    expect(text).toContain('○ fix-checkout')
    expect(await ui.find({ key: 'resume-i' })).toBeUndefined()
    for (const absent of ['Another project', 'Similar name', 'Long gone', 'Nothing needs you']) expect(text).not.toContain(absent)
    // Order: what needs you, then what works, then the quiet ones.
    const at = (s: string) => text.indexOf(s)
    expect(at('Checkout flow fixes')).toBeLessThan(at('Website redesign'))
    expect(at('Website redesign')).toBeLessThan(at('Image optimisation'))
    expect(at('Image optimisation')).toBeLessThan(at('Publish approved posts'))
    expect(at('Publish approved posts')).toBeLessThan(at('Hosting setup'))
    await ui.press({ key: 'resume-e' })
    await ui.unmount()
  }
  expect(w.copied).toEqual(['claude --resume e', 'claude --resume e', 'claude --resume e'])
  // A session quiet for longer than the board shows it has its status erased, not just hidden.
  // (Its emptied file is free to be taken over, here by this very session.)
  const kept = [...w.files.values()].map(f => f.text).join('\n')
  expect(kept).not.toContain('Long gone')
  expect(kept).toContain('Hosting setup')
  expect(w.status.at(-1)).toBe('1 other session needs you: Checkout flow fixes')

  // A session that starts needing you later is announced once, in words.
  expect(w.toasts.filter(t => t.includes('needs you'))).toEqual([])
  w.other('b', { title: 'Website redesign', state: 'needs-you', needs: { kind: 'question' } })
  await $.command.run(SESSIONS)
  await $.command.run(SESSIONS)
  expect(w.toasts.filter(t => t.includes('needs you'))).toEqual(['Website redesign needs you: Has a question for you'])
  expect(w.status.at(-1)).toBe('2 other sessions need you')
})

test('a first run says so instead of looking broken', async ($, on) => {
  world(on)
  await start($)
  await $.command.run(SESSIONS)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^Nothing needs you$/ }))?.text).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /appear here once they start, or restart/ }))?.text).toBeTruthy()
    await ui.unmount()
  }
})

test('under a data rule no title and no step name is written', async ($, on) => {
  const w = world(on, { dataRules: ['zdr'] })
  await start($)
  await $.classic.SessionStart({ source: 'startup', session_title: 'Quarterly numbers' })
  await $.tool.call({ tool: 'TodoWrite', todos: [{ content: 'Reconcile the ledger', status: 'in_progress', activeForm: 'Reconcile the ledger' }] })
  expect(w.mine()?.title).toBeUndefined()
  expect(w.mine()?.steps).toEqual({ done: 0, total: 1 })
  expect([...w.files.values()].map(f => f.text).join('\n')).not.toContain('ledger')
})

test('the options turn step names off and name a busy file', { options: { showStepNames: false, busyFile: '~/render/BUSY.lock', busyLabel: 'Render lane busy' } }, async ($, on) => {
  const w = world(on)
  w.files.set('/Users/x/render/BUSY.lock', { text: 'encode of slots 01-11', mtimeMs: Date.now() - 16 * MIN })
  await start($)
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', items: [{ content: 'Stitch', status: 'completed' }, { content: 'Render', status: 'in_progress' }] })
  expect(w.mine()?.steps).toEqual({ done: 1, total: 2 })
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', advance: true })
  expect(w.mine()?.steps).toEqual({ done: 2, total: 2 })
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Render lane busy · 16m/ }))?.text).toBeTruthy()
  expect((await ui.find({ type: 'Text', text: /encode of slots 01-11/ }))?.text).toBeTruthy()
  await ui.unmount()
})

test('a spare file is taken over, a clash moves to its own file, and a cleared session frees its file', async ($, on) => {
  const w = world(on)
  w.files.set(`${DIR}/spare.json`, { text: '', mtimeMs: Date.now() - MIN })
  await start($)
  expect(JSON.parse(w.files.get(`${DIR}/spare.json`)?.text ?? '{}').id).toBe(ME)
  expect(w.files.size).toBe(1)

  // Another session took the same spare file in the same instant.
  w.other('rival', { title: 'Rival' })
  w.files.set(`${DIR}/spare.json`, w.files.get(`${DIR}/rival.json`) as File)
  w.files.delete(`${DIR}/rival.json`)
  await w.clock.advance(20_000)
  expect(JSON.parse(w.files.get(`${DIR}/${ME}.json`)?.text ?? '{}').id).toBe(ME)
  expect(JSON.parse(w.files.get(`${DIR}/spare.json`)?.text ?? '{}').id).toBe('rival')

  await $.session.end({ reason: 'clear', sessionId: ME, resume: { id: ME } })
  expect(w.files.get(`${DIR}/${ME}.json`)?.text).toBe('')
})

test('a session opened in the home folder joins no project board, and none joins its board', async ($, on) => {
  const w = world(on, { root: '/Users/x' })
  w.other('p', { title: 'Shop work' })
  w.other('q', { title: 'Shop work, other case', root: '/USERS/X/Shop-Site/src' })
  w.other('r', { title: 'Also in home', root: '/Users/x' })
  w.other('t', { title: 'Above home', root: '/Users' })
  await start($)
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(text).toContain('Also in home')
  for (const absent of ['Shop work', 'Above home']) expect(text).not.toContain(absent)
  await ui.unmount()
})

test('a project board ignores home-folder sessions, matches folders in any case, and links by full path', { options: { linkedFolders: '~/shop-site=~/shared/assets, other-place/shop-site=/elsewhere' } }, async ($, on) => {
  const w = world(on)
  w.other('h', { title: 'Taxes in home', root: '/Users/x' })
  w.other('c', { title: 'Same folder, other case', root: '/Users/x/Shop-Site' })
  w.other('l', { title: 'Linked assets', root: '/Users/x/shared/assets/icons' })
  w.other('e', { title: 'Linked elsewhere', root: '/elsewhere' })
  await start($)
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(text).toContain('Same folder, other case')
  expect(text).toContain('Linked assets')
  expect(text).not.toContain('Taxes in home')
  expect(text).not.toContain('Linked elsewhere')
  await ui.unmount()
})

test('a prompt stays marked while other calls finish beside it, and clears when its own call is done', async ($, on) => {
  const w = world(on, { verdict: 'ask' })
  await start($)
  await $.turn.start({ text: '', turnId: 't1' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'make deploy' } })
  expect(w.mine()).toMatchObject({ state: 'needs-you', needs: { kind: 'permission', tool: 'Bash' } })

  // A subagent's calls keep finishing while the prompt is up.
  await $.tool.run({ tool: 'Read', file_path: '/a', tool_use_id: 'r1', agentId: 'helper' })
  await $.tool.call({ tool: 'Read', file_path: '/b', tool_use_id: 'g1', agentId: 'helper' })
  await $.tool.run({ tool: 'Bash', command: 'ls', tool_use_id: 'b2', agentId: 'helper' })
  await $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: {}, tool_use_id: 'r1', agent_id: 'helper' })
  await $.classic.PostToolUse({ tool_name: 'Bash', tool_input: {}, tool_response: {}, tool_use_id: 'b2', agent_id: 'helper' })
  await $.classic.PostToolUse({ tool_name: 'Read', tool_input: {}, tool_response: {}, tool_use_id: 'g1', agent_id: 'helper' })
  expect(w.mine()).toMatchObject({ state: 'needs-you', needs: { tool: 'Bash' } })

  await $.classic.PostToolUse({ tool_name: 'Bash', tool_input: { command: 'make deploy' }, tool_response: {}, tool_use_id: 'b1' })
  expect(w.mine()?.state).toBe('working')
})

test('two asks at once: each keeps its own wait, and the mark lasts until both are answered', async ($, on) => {
  const w = world(on, { verdict: 'ask' })
  await start($)
  await $.turn.start({ text: '', turnId: 't1' })
  await $.classic.PermissionRequest({ tool_name: 'Edit', tool_input: {} })
  await $.classic.PermissionRequest({ tool_name: 'Write', tool_input: {} })
  expect(w.mine()).toMatchObject({ state: 'needs-you', needs: { tool: 'Edit' } })
  await $.tool.run({ tool: 'Edit', file_path: '/a', old_string: 'a', new_string: 'b', tool_use_id: 'e1' })
  expect(w.mine()).toMatchObject({ state: 'needs-you', needs: { tool: 'Write' } })
  await $.tool.run({ tool: 'Write', file_path: '/b', content: '', tool_use_id: 'w1' })
  expect(w.mine()?.state).toBe('working')
})

test('events racing at start make one record, and a stray copy shows once and is emptied', async ($, on) => {
  const w = world(on)
  w.files.set(`${DIR}/free-1.json`, { text: '', mtimeMs: Date.now() - MIN })
  w.files.set(`${DIR}/free-2.json`, { text: '', mtimeMs: Date.now() - MIN })
  w.files.set(`${DIR}/free-3.json`, { text: '', mtimeMs: Date.now() - MIN })
  await Promise.all([start($), $.classic.SessionStart({ source: 'startup', session_title: 'Racing start' }), $.turn.start({ text: '', turnId: 't1' })])
  const holding = () => [...w.files.values()].filter(f => f.text.includes(`"id":"${ME}"`)).length
  expect(holding()).toBe(1)

  w.other('twin-old', { id: 'twin', title: 'Twin' }, 2 * MIN)
  w.other('twin-new', { id: 'twin', title: 'Twin' })
  w.other('me-stray', { id: ME, title: 'Racing start' }, MIN)
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  // One row each: rows are keyed by session id.
  expect(await ui.findAll({ key: 'twin' })).toHaveLength(1)
  expect(await ui.findAll({ key: ME })).toHaveLength(1)
  await ui.unmount()
  expect(holding()).toBe(1)
})

test('a hide window longer than a week is honoured, and the line under the prompt stays short', { options: { hideAfterHours: 240 } }, async ($, on) => {
  const w = world(on)
  w.other('old', { title: 'Eight days quiet' }, 8 * 24 * 60 * MIN)
  w.other('long', { title: 'A session with a very long title that runs on and on', state: 'needs-you', needs: { kind: 'question' } })
  await start($)
  await $.command.run(SESSIONS)
  expect(w.files.get(`${DIR}/old.json`)?.text).toContain('Eight days quiet')
  expect(w.status.at(-1)).toBe('1 other session needs you: A session with a very long title that r…')
})

test('a terminal closed without /exit shows as closed, with its resume command, once its heartbeat stops', async ($, on) => {
  const w = world(on)
  w.other('shut', { title: 'Window closed under it', surface: 'terminal' }, 2 * MIN)
  w.other('open', { title: 'Still open', surface: 'terminal' }, 10_000)
  w.other('app', { title: 'App between turns', surface: 'desktop' }, 30 * MIN)
  await start($)
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(text).toContain('closed 2m')
  expect(text).toContain('○ Still open')
  expect(text).toContain('○ App between turns')
  await ui.press({ key: 'resume-shut' })
  await ui.unmount()
  expect(w.copied).toEqual(['claude --resume shut'])
})

test('task steps survive the process starting again, and a subagent\'s list is not the session\'s', async ($, on) => {
  const w = world(on)
  // The record the previous process of this session left, moments ago.
  w.other('mine', { id: ME, title: 'Steps', state: 'working', steps: { done: 1, total: 3, label: 'Build' } }, 5_000)
  await start($)
  expect(w.mine()).toMatchObject({ state: 'working', steps: { done: 1, total: 3, label: 'Build' } })
  await $.tool.call({ tool: 'mcp__ccd_turn__update_plan', advance: true })
  expect(w.mine()?.steps).toMatchObject({ done: 2, total: 3 })
  await $.tool.call({ tool: 'TodoWrite', todos: [{ content: 'Helper step', status: 'in_progress', activeForm: 'Helper step' }], agentId: 'helper' })
  expect(w.mine()?.steps).toMatchObject({ done: 2, total: 3 })
})

test('a stale record starts idle, a /clear keeps the surface, and resume ids are checked before copying', async ($, on) => {
  const w = world(on)
  w.other('mine', { id: ME, state: 'working' }, 5 * MIN)
  w.other('odd', { title: 'Odd id', state: 'closed', surface: 'terminal', resume: 'x; rm -rf ~' }, MIN)
  await start($)
  expect(w.mine()?.state).toBe('idle')

  await $.session.end({ reason: 'clear', sessionId: ME, resume: { id: ME } })
  w.opts.id = 'after-clear'
  await $.classic.UserPromptSubmit({ prompt: 'next', session_title: 'After clear' })
  expect(w.mine('after-clear')).toMatchObject({ surface: 'terminal', title: 'After clear' })

  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'resume-odd' })
  await ui.unmount()
  expect(w.copied).toEqual([])
})

test('a terminal closed at a prompt leaves "Needs you" a minute later', async ($, on) => {
  const w = world(on)
  w.other('gone', { title: 'Closed at a prompt', state: 'needs-you', needs: { kind: 'permission', tool: 'Bash' }, surface: 'terminal' }, 2 * MIN)
  await start($)
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(text).not.toContain('Needs you')
  expect(text).toContain('closed 2m')
  await ui.unmount()
  expect(w.status.at(-1)).toBeUndefined()
})

test('a folder holding projects is not one: only a repository takes in the sessions inside it', async ($, on) => {
  const w = world(on, { root: '/Users/x/work/shop' })
  w.files.set('/Users/x/work/shop/.git/HEAD', { text: 'ref', mtimeMs: Date.now() })
  w.other('docs', { title: 'All my work', root: '/Users/x/work' })
  w.other('src', { title: 'Inside the repo', root: '/Users/x/work/shop/src' })
  w.other('blog', { title: 'Another project', root: '/Users/x/work/blog' })
  await start($)
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(text).toContain('Inside the repo')
  expect(text).not.toContain('All my work')
  expect(text).not.toContain('Another project')
  await ui.unmount()
})

test('a scripted run shows as closed when it ends; a titled session that loops is not a scheduled job', async ($, on) => {
  const w = world(on, { entry: 'sdk-cli' })
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  expect(w.mine()?.surface).toBe('script')
  await $.classic.UserPromptSubmit({ prompt: 'go', session_title: 'Nightly report' })
  await $.classic.UserPromptSubmit({ prompt: 'again', source: 'schedule_wakeup' })
  expect(w.mine()?.scheduled).toBeUndefined()

  w.other('ran', { title: 'Script that ran', state: 'closed', surface: 'script', resume: 'ran' }, 3 * MIN)
  w.other('u1', { state: 'closed', surface: 'terminal', resume: 'u1', startedAt: new Date(2026, 10, 29, 9, 5).getTime() }, 2 * MIN)
  w.other('u2', { state: 'working', startedAt: new Date(2026, 10, 29, 9, 5).getTime() }, 5_000)
  await $.command.run(SESSIONS)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('\n')
  expect(text).toContain('closed 3m')
  // Two untitled sessions started the same minute are two sessions, not one.
  expect(await ui.findAll({ key: 'u1' })).toHaveLength(1)
  expect(await ui.findAll({ key: 'u2' })).toHaveLength(1)
  await ui.unmount()
})

test('a desktop session opens from its name: a link in a terminal, a button that runs only `open` elsewhere', async ($, on) => {
  const w = world(on, { app: 'local_7289b69e-d521-46f1-be87-85d19d0f3c15' })
  w.other('ask', { title: 'Has a question', state: 'needs-you', needs: { kind: 'question' }, app: 'local_14be88f3-0e25-4286-82ca-a9adb2ca2fc8' })
  w.other('busy', { title: 'Busy in the app', state: 'working', app: 'local_a411f99e-7901-4cef-bdc0-9dc81112e751' }, 5_000)
  w.other('odd', { title: 'Odd id', state: 'idle', app: 'javascript:alert(1)' })
  w.other('term', { title: 'In a terminal', state: 'idle', surface: 'terminal' }, 5_000)
  await start($)
  expect(w.mine()?.app).toBe('local_7289b69e-d521-46f1-be87-85d19d0f3c15')
  await $.command.run(SESSIONS)
  const ASK = 'claude://claude.ai/epitaxy/local_14be88f3-0e25-4286-82ca-a9adb2ca2fc8'
  const BUSY = 'claude://claude.ai/epitaxy/local_a411f99e-7901-4cef-bdc0-9dc81112e751'

  const term = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await term.findAll({ type: 'Link' })).map(l => (l.props as { href: string }).href).sort()).toEqual([ASK, BUSY])
  expect(await term.find({ key: 'open-ask' })).toBeUndefined()
  await term.unmount()

  for (const surface of ['desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.findAll({ type: 'Link' })).toEqual([])
    for (const key of ['open-odd', 'open-term', `open-${ME}`]) expect(await ui.find({ key })).toBeUndefined()
    const text = (await ui.findAll({ type: 'Text' })).map(x => x.text).join('\n')
    for (const name of ['Has a question', 'Busy in the app', 'Odd id', 'In a terminal']) expect(text).toContain(name)
    await ui.press({ key: 'open-ask' })
    await ui.press({ key: 'open-busy' })
    await ui.unmount()
  }
  expect(w.ran).toEqual([['open', ASK], ['open', BUSY], ['open', ASK], ['open', BUSY]])
})

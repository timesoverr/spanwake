// Prefix-safe, allowlist-only projection of CLI events. No provider object is ever
// spread into a public artifact. Tool IDs are local map keys, never output.
const AGENT_FORMAT = 'spanwake.agent/1'
const eventTypes = [
  'session',
  'turn',
  'reply',
  'tool.start',
  'tool.end',
  'usage',
  'finish',
  'error',
  'retry',
  'cancelled',
]
const toolsKnown = ['Shell', 'Read', 'Search', 'Write', 'MCP', 'Web', 'Task', 'Tool', 'Plan']
const toolsMap = new Map(
  Object.entries({
    command_execution: 'Shell',
    file_change: 'Write',
    mcp_tool_call: 'MCP',
    web_search: 'Web',
    collab_tool_call: 'Task',
    dynamic_tool_call: 'Tool',
    todo_list: 'Plan',
    Bash: 'Shell',
    PowerShell: 'Shell',
    Read: 'Read',
    Grep: 'Search',
    Glob: 'Search',
    Write: 'Write',
    Edit: 'Write',
    MultiEdit: 'Write',
    NotebookEdit: 'Write',
    WebFetch: 'Web',
    WebSearch: 'Web',
    Task: 'Task',
    Agent: 'Task',
    TodoWrite: 'Plan',
    ToolSearch: 'Search',
  }),
)
const validCount = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e12
const agentCheck = (ok, msg = 'Invalid agent stream') => {
  if (!ok) throw Error(msg)
}
const isAgent = (x) => x === 'codex' || x === 'claude'
const tick = (n) => Number.isFinite(n) && n >= 0 && n <= 30 * 86400000
const metricKeys = ['input', 'output', 'cached', 'created', 'reasoning']
function projectUsage(u, provider) {
  const data = {}
  for (const [k, a] of [
    ['input', 'input_tokens'],
    ['output', 'output_tokens'],
    ['cached', provider === 'codex' ? 'cached_input_tokens' : 'cache_read_input_tokens'],
    ['created', 'cache_creation_input_tokens'],
    ['reasoning', 'reasoning_output_tokens'],
  ]) {
    if (u?.[a] != null) {
      agentCheck(validCount(u[a]), 'Invalid token count')
      data[k] = u[a]
    }
  }
  // Cache read and creation are separate input buckets on Claude. On Codex
  // cached_input_tokens and reasoning_output_tokens are already included.
  if (provider === 'claude' && data.input != null) data.input += (data.cached || 0) + (data.created || 0)
  return data
}
function cleanEvent(x, clock, last) {
  agentCheck(eventTypes.includes(x?.type))
  const e = { type: x.type }
  if (clock === 'receipt') {
    agentCheck(tick(x.ms) && x.ms >= last, 'Nonmonotonic capture clock')
    e.ms = x.ms
  }
  if (e.type.startsWith('tool.')) {
    agentCheck(toolsKnown.includes(x.tool) && Number.isInteger(x.ref) && x.ref > 0 && x.ref <= 12000)
    e.tool = x.tool
    e.ref = x.ref
  }
  if (x.failed === true) e.failed = true
  if (
    e.failed &&
    [
      'authentication_failed',
      'rate_limit',
      'billing_error',
      'invalid_request',
      'server_error',
      'permission_denied',
    ].includes(x.category)
  )
    e.category = x.category
  if (e.type === 'usage' || e.type === 'finish') {
    for (const k of metricKeys)
      if (x[k] != null) {
        agentCheck(validCount(x[k]))
        e[k] = x[k]
      }
    if (x.reportedMs != null) {
      agentCheck(tick(x.reportedMs))
      e.reportedMs = x.reportedMs
    }
  }
  return e
}
export function agentReader(provider, clock = 'order') {
  agentCheck(isAgent(provider) && ['order', 'receipt'].includes(clock))
  const events = [],
    refs = new Map(),
    done = new Set()
  let serial = 0,
    records = 0,
    terminal = false,
    started = false,
    sessionId,
    turnOpen = false
  const send = (event, ms) => {
    agentCheck(events.length < 12000, 'Too many projected events')
    events.push(cleanEvent({ ...event, ms }, clock, events.at(-1)?.ms ?? 0))
  }
  function tool(id, kind, open, failed, ms) {
    agentCheck(typeof id === 'string' && id.length > 0 && id.length <= 512, 'Missing tool ID')
    const key = id
    if (done.has(key)) return
    if (open && refs.has(key)) return
    if (!refs.has(key))
      refs.set(key, {
        ref: ++serial,
        tool: toolsMap.get(kind) || (kind?.startsWith?.('mcp__') ? 'MCP' : 'Tool'),
      })
    send({ type: open ? 'tool.start' : 'tool.end', ...refs.get(key), failed }, ms)
    if (!open) done.add(key)
  }
  function add(x, ms) {
    agentCheck(++records <= 100000 && x && typeof x.type === 'string', 'Expected one CLI event per line')
    const ty = x.type
    if (provider === 'codex') {
      agentCheck(
        !['system', 'assistant', 'user', 'result', 'stream_event'].includes(ty),
        'Mixed CLI streams',
      )
      if (ty === 'thread.started') {
        agentCheck(!started && !events.length, 'Use one session per file')
        send({ type: 'session' }, ms)
        started = true
      } else if (ty === 'turn.started') {
        agentCheck(!turnOpen, 'Overlapping turns')
        turnOpen = true
        terminal = false
        refs.clear()
        done.clear()
        send({ type: 'turn' }, ms)
      } else if (ty === 'item.started' || ty === 'item.completed') {
        const it = x.item
        agentCheck(typeof it?.type === 'string')
        if (toolsMap.has(it.type))
          tool(
            it.id,
            it.type,
            ty === 'item.started',
            it.status === 'failed' ||
              it.status === 'declined' ||
              (Number.isInteger(it.exit_code) && it.exit_code !== 0) ||
              !!it.error,
            ms,
          )
        else if (it.type === 'agent_message' && ty === 'item.completed') send({ type: 'reply' }, ms)
      } else if (ty === 'turn.completed' || ty === 'turn.failed') {
        agentCheck(!terminal, 'Duplicate terminal event')
        send({ type: 'finish', failed: ty === 'turn.failed', ...projectUsage(x.usage, provider) }, ms)
        terminal = true
        turnOpen = false
      } else if (ty === 'error') send({ type: 'error', failed: true }, ms)
    } else {
      agentCheck(!/^(thread|turn|item)\./.test(ty), 'Mixed CLI streams')
      if (x.session_id && !x.parent_tool_use_id) {
        agentCheck(
          typeof x.session_id === 'string' && (!sessionId || sessionId === x.session_id),
          'Use one session per file',
        )
        sessionId = x.session_id
      }
      if (ty === 'system' && x.subtype === 'init') {
        agentCheck(!started, 'Use one session per file')
        started = true
        send({ type: 'session' }, ms)
      } else if (ty === 'system' && x.subtype === 'api_retry') send({ type: 'retry' }, ms)
      else if (ty === 'assistant' || ty === 'user') {
        const blocks = x.message?.content
        let reply = false
        if (Array.isArray(blocks))
          for (const b of blocks) {
            if (ty === 'assistant' && b?.type === 'text') reply = true
            if (ty === 'assistant' && b?.type === 'tool_use') tool(b.id, b.name, true, false, ms)
            if (ty === 'user' && b?.type === 'tool_result')
              tool(b.tool_use_id, null, false, b.is_error === true, ms)
          }
        if (reply || x.error) send({ type: 'reply', failed: !!x.error, category: x.error }, ms)
      } else if (ty === 'result') {
        agentCheck(!terminal, 'Use one Claude result per file')
        send(
          {
            type: 'finish',
            failed: x.is_error === true || (x.subtype != null && x.subtype !== 'success'),
            ...projectUsage(x.usage, provider),
            reportedMs: x.duration_ms,
          },
          ms,
        )
        terminal = true
      }
      // Deliberately skip stream_event deltas, messages' cumulative usage and
      // hook payloads. The result usage is the single accounting boundary.
    }
  }
  return { add, snapshot: () => ({ format: AGENT_FORMAT, provider, clock, events: events.slice() }) }
}
export function agentSummary(input) {
  const { provider, clock } = input
  agentCheck(
    input.format === AGENT_FORMAT &&
      isAgent(provider) &&
      ['receipt', 'order'].includes(clock) &&
      Array.isArray(input.events) &&
      input.events.length > 0 &&
      input.events.length <= 12000,
    'Expected 1–12000 agent events',
  )
  const events = [],
    tools = [],
    byRef = new Map(),
    usage = {},
    failures = []
  let complete = false,
    reportedMs = null,
    missing = false,
    turns = 0
  for (const x of input.events) {
    const i = events.length
    const e = cleanEvent(x, clock, events.at(-1)?.ms ?? 0)
    events.push(e)
    if (e.type === 'turn') complete = false
    if (e.failed) failures.push(i)
    if (e.type === 'tool.start') {
      agentCheck(!byRef.has(e.ref), 'Duplicate tool start')
      const entry = { ref: e.ref, tool: e.tool, start: i, end: null }
      byRef.set(e.ref, entry)
      tools.push(entry)
    }
    if (e.type === 'tool.end') {
      const entry = byRef.get(e.ref)
      if (!entry) {
        const orphan = { ref: e.ref, tool: e.tool, start: null, end: i, failed: !!e.failed }
        tools.push(orphan)
        byRef.set(e.ref, orphan)
      } else {
        agentCheck(entry.end === null && entry.tool === e.tool, 'Invalid tool pairing')
        entry.end = i
        entry.failed = !!e.failed
        if (clock === 'receipt') entry.duration = e.ms - events[entry.start].ms
      }
    }
    if (e.type === 'finish') {
      turns++
      complete = true
      if (e.input == null || e.output == null) missing = true
      for (const k of metricKeys)
        if (e[k] != null) {
          usage[k] = (usage[k] || 0) + e[k]
          agentCheck(Number.isSafeInteger(usage[k]))
        }
      if (e.reportedMs != null) reportedMs = e.reportedMs
    }
  }
  const data = { format: AGENT_FORMAT, provider, clock, events }
  const tokens = turns && !missing && complete ? usage.input + usage.output : null
  if (tokens != null) agentCheck(Number.isSafeInteger(tokens))
  return {
    data,
    tools,
    usage,
    failures,
    tokens,
    turns,
    complete,
    unpaired: tools.filter((t) => t.start == null || t.end == null).length,
    reportedMs,
    elapsed: clock === 'receipt' ? events.at(-1).ms : null,
  }
}
export function parseAgent(text, force) {
  agentCheck(
    typeof text === 'string' && new TextEncoder().encode(text).length <= 8 * 1024 * 1024,
    'Input exceeds 8 MiB',
  )
  const stripped = text.replace(/^\uFEFF/, '').trim()
  let docs
  try {
    const data = JSON.parse(stripped)
    if (data?.format === AGENT_FORMAT) return agentSummary(data)
    docs = Array.isArray(data) ? data : [data]
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e
    try {
      docs = stripped
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l))
    } catch {
      throw Error('Invalid JSON / JSONL')
    }
  }
  if (!docs.length) return null
  const provider =
    force ||
    (docs.some((d) => /^(thread|turn|item)\./.test(d?.type))
      ? 'codex'
      : docs.some(
            (d) =>
              (d?.type === 'system' && d.subtype === 'init') ||
              d?.type === 'result' ||
              (d?.type === 'assistant' && d.message),
          )
        ? 'claude'
        : null)
  if (!provider) return null
  const reader = agentReader(provider)
  for (const x of docs) reader.add(x)
  return agentSummary(reader.snapshot())
}

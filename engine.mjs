// Spanwake. Pure analysis; no I/O, eval, dynamic imports or global state.
export const LIMIT = 8 * 1024 * 1024
const maxN = 4000,
  types = ['agent', 'model', 'tool', 'retrieval', 'task']
const ensure = (ok, msg) => {
  if (!ok) throw Error(msg)
}
function label(x, fallback) {
  return typeof x === 'string' && x.trim()
    ? x
        .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .trim()
        .slice(0, 110)
    : fallback
}
const num = (x, max = 86400000 * 30) => Number.isFinite(x) && x >= 0 && x <= max
const uid = (x) => typeof x === 'string' && x.trim() && x.length <= 200
function usage(x) {
  if (x == null) return null
  ensure(Number.isSafeInteger(x) && num(x, 1e12), 'Token counts must be nonnegative integers')
  return x
}
export function analyze(data) {
  ensure(
    data && Array.isArray(data.spans) && data.spans.length && data.spans.length <= maxN,
    'Expected 1–4000 spans',
  )
  let byId = new Map(),
    nEdges = 0,
    end = 0
  let spans = data.spans.map((s, i) => {
    ensure(uid(s?.id) && !byId.has(s.id), 'Missing or duplicate span ID')
    ensure(num(s.start) && num(s.duration), 'Expected finite start and duration in milliseconds')
    const deps = s.deps ?? []
    ensure(
      Array.isArray(deps) && deps.every(uid) && new Set(deps).size === deps.length,
      'Invalid or duplicate dependencies',
    )
    nEdges += deps.length
    ensure(nEdges <= 16000, 'Too many dependencies')
    const x = {
      i,
      id: s.id,
      name: label(s.name, 'Span ' + (i + 1)),
      kind: types.includes(s.kind) ? s.kind : 'task',
      start: s.start,
      duration: s.duration,
      end: s.start + s.duration,
      deps: [...deps],
      error: s.error === true,
      input: usage(s.input),
      output: usage(s.output),
      known: Array.isArray(s.deps),
      children: [],
      parents: [],
    }
    end = Math.max(end, x.end)
    byId.set(s.id, x)
    return x
  })
  const ready = [],
    degree = []
  for (const s of spans) {
    for (const d of s.deps) {
      const p = byId.get(d)
      ensure(p && p !== s, 'Missing or self-referencing dependency')
      ensure(p.end <= s.start + 1e-6, 'Dependency ends after child starts')
      s.parents.push(p.i)
      p.children.push(s.i)
    }
    degree.push(s.parents.length)
    if (!s.parents.length) ready.push(s.i)
  }
  for (const index of ready) {
    const s = spans[index]
    s.wait = Math.max(0, s.start - Math.max(0, ...s.parents.map((i) => spans[i].end)))
    for (const child of s.children) if (--degree[child] === 0) ready.push(child)
  }
  ensure(ready.length === spans.length, 'Dependency cycle')
  const tail = data.tail ?? 0
  ensure(num(tail), 'Invalid trailing duration')
  // Latest finish times subject to fixed waits at every join.
  for (let k = ready.length - 1; k >= 0; k--) {
    const s = spans[ready[k]]
    const latest = Math.min(
      end,
      ...s.children.map((i) => spans[i].latest - spans[i].duration - spans[i].wait),
    )
    s.latest = latest
    s.slack = Math.max(0, latest - s.end)
    s.critical = s.slack < 1e-5
  }
  let busy = 0,
    edge = 0,
    peak = 0,
    current = 0,
    events = []
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    busy += Math.max(0, s.end - Math.max(edge, s.start))
    edge = Math.max(edge, s.end)
    if (s.duration > 0) events.push([s.start, 1], [s.end, -1])
  }
  for (const [, v] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1]))
    peak = Math.max(peak, (current += v))
  return {
    name: label(data.name, 'Imported run'),
    spans,
    ready,
    end,
    total: end + tail,
    tail,
    nEdges,
    busy,
    peak,
    tokens: spans.reduce((n, s) => n + (s.input ?? 0) + (s.output ?? 0), 0),
    measured: spans.filter((s) => s.input !== null || s.output !== null).length,
    errors: spans.filter((s) => s.error).length,
    incomplete: spans.filter((s) => !s.known).length,
    containers: Number.isInteger(data.containers) ? data.containers : 0,
  }
}
// Reschedule the entire graph. Targets are array indices, not labels.
// This handles switching branches and simultaneous changes without double counting.
export function simulate(run, targets, cut) {
  ensure(num(cut, 1), 'Reduction must be between 0 and 1')
  let finish = [],
    duration = [],
    start = [],
    end = 0
  for (const i of run.ready) {
    const s = run.spans[i]
    start[i] = s.wait + Math.max(0, ...s.parents.map((j) => finish[j]))
    duration[i] = s.duration * (targets.has(i) ? 1 - cut : 1)
    finish[i] = start[i] + duration[i]
    end = Math.max(end, finish[i])
  }
  return { start, finish, duration, total: end + run.tail, saved: Math.max(0, run.end - end) }
}
export function rank(run, cut = 0.5) {
  // Removing a single node's work only affects paths through that node.
  // At each layer, an alternative can take over at an incoming edge or
  // an independent exit. Use a reusable DP buffer for dense/long traces.
  const finish = new Float64Array(run.spans.length)
  const single = (target) => {
    let end = 0
    for (const i of run.ready) {
      const s = run.spans[i]
      let start = 0
      for (const p of s.parents) start = Math.max(start, finish[p])
      finish[i] = start + s.wait + s.duration * (target === i ? 1 - cut : 1)
      end = Math.max(end, finish[i])
    }
    return Math.max(0, run.end - end)
  }
  return run.spans
    .map((s) => ({ i: s.i, saved: s.critical ? single(s.i) : 0 }))
    .sort((a, b) => b.saved - a.saved || run.spans[b.i].duration - run.spans[a.i].duration)
}
export function safeExport(run) {
  return {
    name: 'Timing snapshot',
    tail: run.tail,
    spans: run.spans.map((s) => ({
      id: String(s.i),
      name: 'Span ' + (s.i + 1),
      kind: s.kind,
      start: s.start,
      duration: s.duration,
      ...(s.known ? { deps: s.parents.map(String) } : {}),
      error: s.error,
      input: s.input,
      output: s.output,
    })),
  }
}
export function compare(a, b) {
  let groups = new Map()
  for (const [side, r] of [a, b].entries())
    for (const s of r.spans) {
      const key = JSON.stringify([s.kind, s.name])
      if (!groups.has(key))
        groups.set(key, { name: s.name, kind: s.kind, time: [0, 0], count: [0, 0], tokens: [0, 0] })
      const g = groups.get(key)
      g.time[side] += s.duration
      g.count[side]++
      g.tokens[side] += (s.input ?? 0) + (s.output ?? 0)
    }
  return [...groups.values()].sort(
    (a, b) => Math.abs(b.time[1] - b.time[0]) - Math.abs(a.time[1] - a.time[0]),
  )
}
function otlp(raw) {
  const time = (v) => {
    ensure(
      typeof v === 'string' && /^\d{1,20}$/.test(v),
      'OTLP timestamps must be decimal nanosecond strings',
    )
    return BigInt(v)
  }
  const ids = new Map(),
    containers = new Set()
  let lo, hi
  for (const s of raw) {
    ensure(uid(s.spanId) && !ids.has(s.spanId), 'Duplicate or missing OTLP span ID')
    const a = time(s.startTimeUnixNano),
      b = time(s.endTimeUnixNano)
    ensure(b >= a, 'Negative OTLP duration')
    if (lo === undefined || a < lo) lo = a
    if (hi === undefined || b > hi) hi = b
    ids.set(s.spanId, { s, a, b })
    if (s.parentSpanId) containers.add(s.parentSpanId)
  }
  const done = new Set()
  for (const id of ids.keys()) {
    const path = new Set()
    for (let k = id; ids.has(k) && !done.has(k); k = ids.get(k).s.parentSpanId) {
      ensure(!path.has(k), 'OTLP parent cycle')
      path.add(k)
    }
    for (const k of path) done.add(k)
  }
  const spans = []
  let last = lo
  for (const [id, { s, a, b }] of ids) {
    if (containers.has(id)) continue
    if (b > last) last = b
    const attr = new Map((s.attributes ?? []).map((x) => [x.key, x.value]))
    const str = (k) => attr.get(k)?.stringValue
    const count = (k) => {
      const val = attr.get('gen_ai.usage.' + k + '_tokens')?.intValue
      return val == null ? null : Number(val)
    }
    const op = str('gen_ai.operation.name') || ''
    const kind =
      op === 'execute_tool' || str('gen_ai.tool.name')
        ? 'tool'
        : op === 'retrieval'
          ? 'retrieval'
          : op.includes('agent')
            ? 'agent'
            : str('gen_ai.request.model') ||
                ['chat', 'generate_content', 'embeddings', 'text_completion'].includes(op) ||
                count('input') != null
              ? 'model'
              : 'task'
    const links = attr.get('spanwake.depends_on')?.arrayValue
    const deps = links ? (links.values ?? []) : undefined
    spans.push({
      id,
      name: str('gen_ai.tool.name') || s.name,
      kind,
      start: Number(a - lo) / 1e6,
      duration: Number(b - a) / 1e6,
      ...(deps ? { deps: deps.map((v) => v.stringValue) } : {}),
      input: count('input'),
      output: count('output'),
      error: s.status?.code === 2,
    })
  }
  return analyze({
    name: raw.find((s) => !s.parentSpanId)?.name || 'OTLP trace',
    spans,
    tail: Number(hi - last) / 1e6,
    containers: ids.size - spans.length,
  })
}
export function parse(text) {
  ensure(
    typeof text === 'string' && new TextEncoder().encode(text).length <= LIMIT,
    'Input too large (8 MiB maximum)',
  )
  let docs
  try {
    const data = JSON.parse(text)
    docs = Array.isArray(data) ? data : [data]
  } catch {
    try {
      docs = text
        .split(/\r?\n/)
        .filter((x) => x.trim())
        .map((x) => JSON.parse(x))
    } catch {
      throw Error('Expected JSON or one OTLP export per line')
    }
  }
  ensure(docs.length, 'No trace data found')
  if (docs.length === 1 && docs[0]?.spans) return [analyze(docs[0])]
  const groups = new Map()
  let n = 0
  for (const doc of docs) {
    ensure(Array.isArray(doc?.resourceSpans), 'Expected a Spanwake run or OTLP resourceSpans')
    for (const r of doc.resourceSpans)
      for (const g of r.scopeSpans ?? [])
        for (const s of g.spans ?? []) {
          ensure(uid(s.traceId) && ++n <= maxN, 'Expected trace IDs and at most 4000 spans per file')
          if (!groups.has(s.traceId)) groups.set(s.traceId, [])
          groups.get(s.traceId).push(s)
        }
  }
  ensure(groups.size, 'No OTLP spans')
  return [...groups.values()].map(otlp)
}
// Exact pair scan for small runs. At least one target must have zero slack:
// changing only off-critical nodes leaves an original longest path intact.
export function pairs(run, cut = 0.5) {
  ensure(run.spans.length <= 96, 'Pair analysis supports up to 96 spans')
  ensure(num(cut, 1), 'Invalid reduction')
  const single = new Map(rank(run, cut).map((x) => [x.i, x.saved]))
  const out = []
  for (let i = 0; i < run.spans.length; i++)
    for (let j = 0; j < i; j++) {
      if (!run.spans[i].critical && !run.spans[j].critical) continue
      const saved = simulate(run, new Set([i, j]), cut).saved
      out.push({ i, j, saved, interaction: saved - single.get(i) - single.get(j) })
    }
  return out.sort((a, b) => b.saved - a.saved || b.interaction - a.interaction)
}

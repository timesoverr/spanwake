import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { agentSummary, parseAgent } from '../agents.mjs'
import { diagnose, alignCalls, compareAgents, modelTable, markdown } from '../diagnostics.mjs'

const sentinel = 'PRIVATE_RESULT_MARKER'
const sample = (name) => parseAgent(readFileSync('examples/' + name + '.json', 'utf8'))
const slow = sample('loop'),
  fast = sample('compact-agent')
const raw = (records) => parseAgent(records.map((x) => JSON.stringify(x)).join('\n'))
const start = { type: 'turn.started' }
const finish = {
  type: 'turn.completed',
  usage: { input_tokens: 4500, output_tokens: 60, cached_input_tokens: 400 },
}
const call = (i, command = sentinel, text = sentinel, failed = false) => {
  const id = String(i),
    type = 'command_execution'
  return [
    { type: 'item.started', item: { id, type, command } },
    { type: 'item.completed', item: { id, type, exit_code: failed ? 1 : 0, aggregated_output: text } },
  ]
}
const three = (fn = call) => [1, 2, 3].flatMap((i) => fn(i))
const run = (events) => raw([start, ...events, finish])
const fixture = (ms, tokens) =>
  agentSummary({
    format: 'spanwake.agent/1',
    provider: 'codex',
    clock: 'receipt',
    events: [
      { type: 'session', ms: 0 },
      { type: 'finish', ms, input: tokens, output: 0 },
    ],
  })
test('simulation has one two-call cycle, exact duplicate bytes and event evidence', () => {
  const r = diagnose(slow, fast)
  assert.equal(r.flagged, 1)
  const x = r.loops[0]
  assert.deepEqual(x.pattern, ['MCP', 'Shell'])
  assert.deepEqual([x.times, x.first, x.last, x.repeatMs], [3, 7, 18, 4260])
  assert.equal(r.context.repeated, 28 * 1024)
  assert.equal(r.context.bytes, 51456)
  assert.equal(r.cache.ratio, 0.15)
  assert.deepEqual(
    r.recommendations.map((x) => x.code),
    ['loop', 'context', 'mcpSlow', 'regression', 'cache'],
  )
  assert.deepEqual(r.comparison.regressions, ['time', 'tokens', 'tools', 'loops', 'repeatBytes'])
  assert.equal(r.comparison.diff.added, 5)
  assert.equal(diagnose(fast).flagged, 0)
  assert.match(markdown(r, true), /检查停滞循环/)
})
test('Codex projection conserves equality, discards text, and counts UTF-8', () => {
  const a = run(three((i) => call(i, sentinel, '雪🌊')))
  const r = diagnose(a)
  assert.equal(r.context.repeated, 14)
  assert.deepEqual(r.context.duplicates[0].events, [3, 5, 7])
  assert.equal(r.flagged, 1)
  assert.equal(r.loops[0].repeatMs, null)
  assert.deepEqual(diagnose(parseAgent(JSON.stringify(a.data))), r)
  assert.doesNotMatch(JSON.stringify([a, r, markdown(r)]), /PRIVATE_RESULT_MARKER|雪🌊/)
})
test('three failures stop retries, different requests and changing output do not', () => {
  const r = diagnose(run(three((i) => call(i, sentinel, String(i), true))))
  assert.equal(r.recommendations[0].code, 'retry')
  assert.equal(r.loops[0].outcome, 'failed')
  assert.equal(diagnose(run(three((i) => call(i, String(i))))).loops.length, 0)
  const changing = diagnose(run(three((i) => call(i, sentinel, String(i)))))
  assert.equal(changing.loops[0].outcome, 'changing')
  assert.equal(changing.flagged, 0)
  assert.equal(diagnose(run(three((i) => call(i, sentinel, '')))).loops[0].outcome, 'unverified')
  assert.equal(diagnose(run([...call(1), ...call(2)])).loops.length, 0)
})
test('overlapping, interrupted and cross-turn repeats do not trigger', () => {
  const xs = three()
  const overlap = [xs[0], xs[2], xs[1], xs[3], xs[4], xs[5]]
  assert.equal(diagnose(run(overlap)).loops.length, 0)
  assert.equal(diagnose(run([...call(1), ...call(2), ...call(3, 'else'), ...call(4)])).loops.length, 0)
  assert.equal(diagnose(raw([1, 2, 3].flatMap(() => [start, ...call(1), finish]))).loops.length, 0)
})
test('Claude MCP argument order, usage buckets, allowlisted model and endpoints', () => {
  const events = [{ type: 'system', subtype: 'init', model: 'claude-sonnet-' + sentinel }]
  for (let i = 1; i <= 4; i++) {
    const id = String(i)
    const input = i % 2 ? { a: 1, b: sentinel } : { b: sentinel, a: 1 }
    events.push({
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', name: 'mcp__' + sentinel + (i === 4 ? '2' : ''), id, input }],
      },
    })
    events.push({
      type: 'user',
      message: {
        content: [
          {
            type: 'tool_result',
            tool_use_id: id,
            is_error: i === 4,
            content: [{ type: 'text', text: sentinel }],
          },
        ],
      },
    })
  }
  events.push({
    type: 'result',
    usage: {
      input_tokens: 40,
      output_tokens: 10,
      cache_read_input_tokens: 25,
      cache_creation_input_tokens: 35,
    },
  })
  const a = raw(events),
    r = diagnose(a)
  assert.equal(r.model, 'Claude Sonnet')
  assert.equal(r.tokens, 110)
  assert.equal(r.cache.ratio, 0.25)
  assert.equal(r.loops[0].times, 3)
  assert.deepEqual(
    r.mcp.map((x) => [x.count, x.failed, x.p95]),
    [
      [3, 0, null],
      [1, 1, null],
    ],
  )
  assert.ok(r.recommendations.some((x) => x.code === 'mcpFail'))
  assert.ok(!JSON.stringify([r, a]).includes(sentinel))
})
test('Codex MCP results, server separation and nearest rank latency', () => {
  const events = three((i) => {
    const meta = {
      id: String(i),
      type: 'mcp_tool_call',
      arguments: {},
      server: sentinel,
      tool: sentinel,
    }
    return [
      { type: 'item.started', item: meta },
      {
        type: 'item.completed',
        item: { ...meta, result: { content: [{ type: 'text', text: sentinel }] } },
      },
    ]
  })
  assert.equal(diagnose(run(events)).flagged, 1)
  events[0].item.server = 'other'
  assert.throws(() => run(events), /Inconsistent/)
  events[1].item.server = 'other'
  assert.equal(diagnose(run(events)).flagged, 0)
  const m = diagnose(slow).mcp[0]
  assert.deepEqual([m.p50, m.p95, m.totalMs, m.worst], [1600, 1780, 4820, 16])
})
test('older captures cannot assert identities, missing and invalid counters stay unknown', () => {
  const a = structuredClone(slow.data)
  for (const e of a.events) {
    delete e.callGroup
    delete e.textGroup
    delete e.bytes
  }
  a.model = sentinel
  a.events.at(-1).cached = 1e6
  const r = diagnose(agentSummary(a), fast)
  assert.equal(r.model, 'Unknown')
  assert.equal(r.flagged, 0)
  assert.equal(r.cache.ratio, null)
  assert.equal(r.context.ratio, null)
  assert.ok(r.recommendations.some((x) => x.code === 'coverage'))
  assert.equal(r.comparison.rows.find((x) => x.key === 'loops').delta, null)
  assert.equal(
    diagnose(
      raw([
        start,
        finish,
        start,
        { type: 'turn.completed', usage: { input_tokens: 300, output_tokens: 10 } },
      ]),
    ).cache.ratio,
    null,
  )
  a.events[2].callGroup = sentinel
  assert.throws(() => agentSummary(a))
})
test('model groups exclude unfinished sessions from their medians', () => {
  const incomplete = raw([start, ...call(1)])
  const g = modelTable([fixture(100, 12), fixture(600, 14), incomplete])[0]
  assert.equal(g.count, 3)
  assert.equal(g.completed, 2)
  assert.deepEqual(g.observed, { n: 2, median: 350 })
  assert.deepEqual(g.tokens, { n: 2, median: 13 })
  assert.equal(g.reported.n, 0)
  assert.equal(compareAgents(fast, incomplete).valid, false)
})
test('regression guards relative boundary, absolute floors, and common clock', () => {
  const a = fixture(1000, 20),
    b = fixture(1200, 50)
  assert.deepEqual(compareAgents(a, b).regressions, ['time'])
  assert.deepEqual(compareAgents(a, b, 21).regressions, [])
  assert.equal(compareAgents(a, run([])).clock, null)
  assert.equal(compareAgents(slow, fast).clock, 'elapsed')
  assert.throws(() => compareAgents(a, b, -1))
})
test('alignment preserves status changes, additions and size bound', () => {
  const a = [
    { tool: 'Shell', end: 3 },
    { tool: 'MCP', end: 5 },
  ]
  const d = alignCalls(a, [{ ...a[0], failed: true }, { tool: 'Read', end: 5 }, a[1]])
  assert.deepEqual(
    d.rows.map((x) => x.op),
    ['status', 'added', 'matched'],
  )
  assert.equal(alignCalls(Array(1800), Array(1800)).limited, true)
})
test('bounded detector handles 5,000 serial steps and long primitive patterns', () => {
  const r = diagnose(run(Array.from({ length: 5000 }, (_, i) => call(i, 'step' + (i % 6))).flat()))
  assert.equal(r.loops.length, 1)
  assert.equal(r.loops[0].period, 6)
  assert.equal(r.loops[0].times, 833)
  assert.equal(r.context.repeated, 4999 * sentinel.length)
})
test('CLI emits safe reports and gates loops, budget, regressions and invalid combinations', () => {
  const temp = mkdtempSync(join(tmpdir(), 'sw-test-'))
  const file = join(temp, 'agent.jsonl')
  writeFileSync(file, [start, ...three(), finish].map((e) => JSON.stringify(e)).join('\n'))
  const cli = (...args) => spawnSync(process.execPath, ['cli.mjs', ...args], { encoding: 'utf8' })
  const left = 'examples/compact-agent.json',
    right = 'examples/loop.json'
  const gate = cli(file, '--fail-loops')
  assert.equal(gate.status, 1)
  assert.deepEqual(JSON.parse(gate.stdout)[0].breach, ['loops'])
  assert.ok(!gate.stdout.includes(sentinel))
  assert.ok(!cli(file, '--markdown').stdout.includes(sentinel))
  assert.match(cli(file, '--markdown').stdout, /stalled loop/)
  assert.equal(cli(right, '--max-repeat-bytes', '28672').status, 0)
  assert.equal(cli(right, '--max-repeat-bytes', '28671').status, 1)
  assert.equal(cli(right, '--fail-regression', '--baseline', left).status, 1)
  assert.equal(cli(left, '--fail-regression', '--baseline', right).status, 0)
  assert.equal(cli(file, '--fail-regression', '--baseline', left).status, 1)
  assert.equal(cli(file, '--fail-regression').status, 2)
  assert.equal(cli(file, '--baseline', 'examples/review.json').status, 2)
  assert.equal(cli(file, '--threshold', 'NaN').status, 2)
})
test('partial overlap credits prior full lines once per occurrence and never double counts full copies', () => {
  const line = '独立测试'.repeat(16) + '\n'
  const a = line + line + 'version A'
  const b = line + 'version B'
  const r = diagnose(run([...call(1, 'a', a), ...call(2, 'b', b), ...call(3, 'c', b)]))
  assert.equal(r.context.partial, Buffer.byteLength(line))
  assert.equal(r.context.exact, Buffer.byteLength(b))
  assert.equal(r.context.repeated, r.context.exact + r.context.partial)
  assert.deepEqual(r.context.overlaps, [{ event: 5, source: 3, extra: Buffer.byteLength(line) }])
  assert.ok(!JSON.stringify(r).includes(line))
  assert.equal(
    diagnose(run([...call(1, 'x', 'small\nA'), ...call(2, 'y', 'small\nB')])).context.partial,
    0,
  )
  const first = 'abc'.repeat(500) + '\n'
  assert.ok(
    diagnose(run([...call(1, 'x', first + 'A'), ...call(2, 'y', first + 'B')])).recommendations.some(
      (x) => x.code === 'overlap',
    ),
  )
})
test('a failing command and unchanged supporting reads count as a recurring failure', () => {
  const r = diagnose(
    run(three((i) => [...call(i * 2, 'a', 'ok'), ...call(i * 2 + 1, 'b', 'error', true)])),
  )
  assert.equal(r.loops[0].failures, 3)
  assert.equal(r.loops[0].period, 2)
  assert.equal(r.recommendations[0].code, 'retry')
})

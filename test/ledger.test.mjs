import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { agentReader, parseAgent } from '../agents.mjs'
import { diagnose, loopWatcher } from '../diagnostics.mjs'
import {
  historyRecord,
  backupRows,
  restoreRows,
  historyTrends,
  ledgerStats,
  validDay,
  parseRates,
  costScenario,
  jobSummary,
} from '../ledger.mjs'

const temp = mkdtempSync(join(tmpdir(), 'sw-ledger-'))
const slow = 'examples/loop.json',
  fast = 'examples/compact-agent.json'
const record = (file = slow, day = '2026-06-07', task = 'review') => {
  const a = parseAgent(readFileSync(file, 'utf8'))
  return historyRecord(a, diagnose(a), task, day, randomUUID())
}
const price = parseRates('2,0.5,2.5,8')
const run = (args, extra = {}) =>
  spawnSync(process.execPath, args, {
    encoding: 'utf8',
    env: { ...process.env, ...extra },
    timeout: 15000,
  })
const canary = 'PRIVATE_TRACE_NEVER_EXPORT'
function pair(i, command = canary, result = canary, bad = false) {
  const item = { type: 'command_execution', id: String(i) }
  return [
    { type: 'item.started', item: { ...item, command } },
    { type: 'item.completed', item: { ...item, aggregated_output: result, exit_code: bad ? 1 : 0 } },
  ]
}
const begin = { type: 'turn.started' }
const end = {
  type: 'turn.completed',
  usage: { input_tokens: 500, output_tokens: 20, cached_input_tokens: 100 },
}
const serial = [begin, ...pair(1), ...pair(2), ...pair(3)]
const source = join(temp, 'raw.jsonl')
writeFileSync(source, [...serial, end].map((x) => JSON.stringify(x)).join('\n'))
function observer() {
  const warnings = []
  const feed = agentReader(
    'codex',
    'order',
    loopWatcher((x) => warnings.push(x)),
  )
  return { warnings, send: (xs) => xs.forEach((x) => feed.add(x)) }
}
test('warning arrives before the terminal event and does not spam a long streak', () => {
  const w = observer()
  w.send(serial.slice(0, -1))
  assert.equal(w.warnings.length, 0)
  w.send(serial.slice(-1))
  assert.deepEqual(w.warnings, [
    { first: 2, last: 7, period: 1, times: 3, pattern: ['Shell'], outcome: 'unchanged' },
  ])
  for (let i = 4; i <= 100; i++) w.send(pair(i))
  assert.equal(w.warnings.length, 1)
  w.send([end, ...serial])
  assert.equal(w.warnings.length, 2)
})
test('warnings respect concurrency, order changes, and unknown result evidence', () => {
  const w = observer()
  const [a, b] = pair(0),
    [c, d] = pair(1)
  w.send([begin, a, c, b, d, ...pair(2), ...pair(3), end])
  assert.equal(w.warnings.length, 0)
  for (const k of ['', 'changing']) {
    const z = observer()
    z.send([begin, ...[1, 2, 3].flatMap((i) => pair(i, 'same', k ? k + i : k))])
    assert.equal(z.warnings.length, 0)
  }
})
test('period-six failure with stable supporting reads alerts once', () => {
  const w = observer()
  w.send([begin])
  for (let i = 0; i < 30; i++) w.send(pair(i, 'cmd' + (i % 6), 'same', i % 6 === 1))
  assert.equal(w.warnings.length, 1)
  assert.equal(w.warnings[0].period, 6)
  assert.equal(w.warnings[0].outcome, 'failed')
})
test('capture warning only appears on stderr and quiet mode preserves the same trace', () => {
  const invoke = (args) =>
    spawnSync(process.execPath, ['capture.mjs', 'codex', '--order-only', ...args], {
      input: readFileSync(source),
      encoding: 'utf8',
    })
  const a = invoke([]),
    b = invoke(['--quiet-loops'])
  assert.equal(a.status, 0)
  assert.match(a.stderr, /loop warning/)
  assert.doesNotMatch(b.stderr, /loop warning/)
  assert.equal(a.stdout, b.stdout)
  assert.ok(!(a.stdout + a.stderr).includes(canary))
})
test('calendar, backup allowlist, repeated IDs and counter consistency', () => {
  assert.ok(!validDay('2025-02-29') && validDay('2024-02-29'))
  const row = record()
  const data = backupRows([{ ...row, raw: canary }])
  assert.ok(!JSON.stringify(data).includes(canary))
  assert.deepEqual(restoreRows(data), [row])
  assert.throws(() => restoreRows({ ...data, rows: [row, row] }))
  for (const patch of [
    { task: canary },
    { id: canary },
    { day: '2025-04-31' },
    { elapsed: -4 },
    { tokens: 100 },
    { cached: 999999 },
    { provider: canary },
    { model: canary },
    { loops: 9000 },
  ]) {
    assert.throws(() => restoreRows({ ...data, rows: [{ ...row, ...patch }] }))
  }
})
test('pricing partitions input, cached reads and cache creation without double counting', () => {
  const a = costScenario(record(), price)
  assert.equal(a.input, (12240 * 2) / 1e6)
  assert.equal(a.output, (1710 * 8) / 1e6)
  assert.ok(Math.abs(a.usd - 0.03924) < 1e-10)
  const b = costScenario(record(fast), price)
  assert.equal(b.write, (1750 * 2.5) / 1e6)
  assert.equal(b.input, ((8750 - 4460 - 1750) * 2) / 1e6)
  assert.equal(costScenario(record(), null), null)
  for (const bad of ['1,-1,2,4', '1,,1,1', '1,2,3', '1,2,3,NaN', '1,2,3,Infinity'])
    assert.throws(() => parseRates(bad))
})
test('missing cache counters and unfinished traces cannot be priced', () => {
  const a = parseAgent(
    JSON.stringify([begin, { ...end, usage: { input_tokens: 100, output_tokens: 10 } }]),
  )
  const row = historyRecord(a, diagnose(a), 'docs', '2026-03-11', randomUUID())
  assert.equal(row.tokens, 110)
  assert.equal(costScenario(row, price), null)
  const b = parseAgent(JSON.stringify(serial))
  assert.throws(() => historyRecord(b, diagnose(b), 'docs', '2026-03-11', randomUUID()))
})
test('daily trends use calendar windows, task and provider filters and separated clocks', () => {
  const rows = [
    record(),
    record(fast, '2026-06-06', 'debug'),
    record(slow, '2026-06-06'),
    record(slow, '2026-05-30'),
  ]
  const opts = { days: 2, until: '2026-06-07', runs: 20, rates: price }
  const r = historyTrends(rows, opts)
  assert.deepEqual(
    r.byDay.map((g) => g.key),
    ['2026-06-06', '2026-06-07'],
  )
  assert.equal(r.byTask.length, 2)
  assert.equal(r.byTask.find((x) => x.key === 'review').daily.length, 2)
  assert.equal(r.summary.tokens.median, 16110)
  assert.equal(r.summary.elapsed.n, 3)
  assert.equal(r.summary.reportedMs.n, 1)
  assert.equal(r.summary.loopRate, 2 / 3)
  assert.equal(r.projection.tokens.median, 322200)
  assert.ok(Math.abs(r.projection.usd.median - 0.7848) < 1e-8)
  assert.equal(historyTrends(rows, { ...opts, provider: 'codex' }).projection.usd, null)
  assert.equal(historyTrends(rows, { ...opts, task: 'debug' }).summary.count, 1)
  assert.equal(ledgerStats([1, null, 5]).median, 3)
  assert.equal(ledgerStats([null]).total, null)
  assert.throws(() => historyTrends(rows, { runs: 0 }))
})
test(
  'SQLite append, read, local export, browser interchange and exclusive backup writes',
  { skip: Number(process.versions.node.split('.')[0]) < 22 },
  () => {
    const db = join(temp, 'data.sqlite')
    const invoke = (...args) => run(['history.mjs', ...args, '--db', db])
    for (const file of [slow, fast, source])
      assert.equal(invoke('add', file, '--task', 'tests').status, 0)
    const backup = join(temp, 'saved.json')
    assert.equal(invoke('export', backup).status, 0)
    const saved = readFileSync(backup, 'utf8')
    assert.ok(!saved.includes(canary))
    assert.ok(!readFileSync(db).includes(Buffer.from(canary)))
    assert.equal(restoreRows(JSON.parse(saved)).length, 3)
    assert.equal(invoke('export', backup).status, 2)
    const result = invoke('report', '--rates', '2,0.5,2.5,8', '--task', 'tests')
    assert.equal(JSON.parse(result.stdout).projection.usd.n, 3)
  },
)
test('GitHub step summaries append on a failed gate without reflecting private tool data', () => {
  const path = join(temp, 'job.md')
  writeFileSync(path, 'previous step\n')
  const r = run(
    ['cli.mjs', source, '--github-summary', '--fail-loops', '--rates', '2,0.5,2.5,8', '--runs', '5'],
    { GITHUB_STEP_SUMMARY: path },
  )
  assert.equal(r.status, 1)
  const body = readFileSync(path, 'utf8')
  assert.match(body, /previous step\n## Spanwake/)
  assert.match(body, /CHECK FAILED/)
  assert.match(body, /5 identical runs/)
  assert.ok(!body.includes(canary))
  assert.equal(run(['cli.mjs', source, '--github-summary'], { GITHUB_STEP_SUMMARY: '' }).status, 2)
  assert.ok(
    Buffer.byteLength(
      jobSummary(diagnose(parseAgent(readFileSync(source, 'utf8'))), [], 'a\n'.repeat(200000)),
    ) < 130000,
  )
})
test('cost limits gate total scenario, reject malformed options and fail on missing breakdown', () => {
  const call = (...args) => run(['cli.mjs', slow, '--rates', '2,0.5,2.5,8', ...args])
  assert.equal(call('--runs', '30', '--max-usd', '1').status, 1)
  assert.equal(call('--runs', '30', '--max-usd', '2').status, 0)
  assert.equal(call('--runs', '0').status, 2)
  assert.equal(run(['cli.mjs', slow, '--max-usd', '1']).status, 2)
  const file = join(temp, 'missing.json')
  writeFileSync(file, JSON.stringify([begin, { ...end, usage: { input_tokens: 3, output_tokens: 1 } }]))
  assert.equal(run(['cli.mjs', file, '--max-usd', '1', '--rates', '2,0.5,2.5,8']).status, 1)
})
test('cost gate respects an exact decimal boundary and invalid traces still publish a safe job status', () => {
  const exact = run(['cli.mjs', slow, '--rates', '2,0.5,2.5,8', '--runs', '30', '--max-usd', '1.1772'])
  assert.equal(exact.status, 0)
  const path = join(temp, 'invalid.md')
  const bad = run(['cli.mjs', join(temp, canary), '--github-summary'], { GITHUB_STEP_SUMMARY: path })
  assert.equal(bad.status, 2)
  const note = readFileSync(path, 'utf8')
  assert.match(note, /INPUT ERROR/)
  assert.ok(!note.includes(canary))
})

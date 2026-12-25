import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { pairs, analyze, simulate, parse, compare, safeExport, rank, LIMIT } from '../engine.mjs'
import { recorder } from '../recorder.mjs'
const get = (file) => readFileSync('examples/' + file + '.json', 'utf8')
const [review] = parse(get('review')),
  [compact] = parse(get('compact'))
const s = (id, start = 0, duration = 1, ...deps) => ({ id, start, duration, deps })
const make = (...spans) => analyze({ spans })
const cut = (r, ...ids) => simulate(r, new Set(ids), 0.5)
test('parallel branch clips a 3350ms win to 2500ms', () => {
  assert.equal(review.total, 12800)
  assert.equal(review.peak, 3)
  assert.equal(review.tokens, 24122)
  assert.equal(review.busy, 12450)
  assert.deepEqual(rank(review)[0], { i: 5, saved: 2500 })
  assert.equal(cut(review, 5).total, 10300)
  assert.equal(cut(review, 3).saved, 0)
  assert.equal(cut(review, 4, 5).saved, 3100)
  assert.equal(pairs(review)[0].saved, 3625)
  assert.equal(pairs(review).find((x) => x.i === 5 && x.j === 4).interaction, 600)
})
test('slack at join and tie', () => {
  const r = make(s('a', 0, 20), s('b', 0, 20), s('c', 0, 18), s('d', 23, 4, 'a', 'b', 'c'))
  assert.deepEqual(
    r.spans.map((x) => x.slack),
    [0, 0, 2, 0],
  )
  assert.equal(cut(r, 0).saved, 0)
  assert.equal(cut(r, 0, 1).saved, 2)
  assert.equal(cut(r, 0, 1, 2).saved, 10)
})
test('touching boundaries, fixed waits, trailing envelope and reversed input', () => {
  const r = analyze({ spans: [s('c', 25, 5, 'b'), s('b', 12, 8, 'a'), s('a', 2, 10)], tail: 7 })
  assert.equal(r.total, 37)
  assert.equal(r.peak, 1)
  assert.equal(cut(r, 2).total, 32)
  assert.deepEqual(simulate(r, new Set([0, 1, 2]), 1).start, [7, 2, 2])
})
test('native comparison groups names safely', () => {
  assert.equal(compare(review, compact)[0].name, 'Review')
  assert.equal(compare(review, compact)[0].time[1], 3150)
  assert.equal(compare(make({ ...s('a'), name: '__proto__' }), review).length, 9)
})
test('traces never echo prompts, errors or IDs into anonymous export', () => {
  const x = { ...s('secret'), name: 'secret', prompt: 'secret', input: 0, error: true }
  const a = safeExport(make(x, s('other', 1, 4, 'secret')))
  assert.ok(!JSON.stringify(a).includes('secret'))
  assert.equal(analyze(a).errors, 1)
  assert.equal(analyze(a).total, 5)
})
test('empty or oversize', () => {
  for (const x of ['{}', '[]', '!', '{"spans":[]}', ' '.repeat(LIMIT + 1)]) assert.throws(() => parse(x))
})
for (const [msg, spans] of Object.entries({
  missing: [s('a', 0, 1, 'b')],
  duplicate: [s('a'), s('a')],
  cycle: [s('a', 0, 0, 'b'), s('b', 0, 0, 'a')],
  self: [s('a', 0, 0, 'a')],
  overlap: [s('a'), s('b', 0, 1, 'a')],
  badDuration: [s('a', 0, -1)],
  nonfinite: [s('a', 0, Infinity)],
  badTokens: [{ ...s('a'), output: 1.1 }],
  repeated: [s('a'), s('b', 1, 1, 'a', 'a')],
  tooMany: Array.from({ length: 4001 }, (_, i) => s(String(i))),
}))
  test('reject ' + msg, () => assert.throws(() => make(...spans)))
test('actual OpenTelemetry Python SDK capture', () => {
  const [r] = parse(get('measured'))
  assert.equal(r.spans.length, 5)
  assert.equal(r.containers, 1)
  assert.equal(r.peak, 3)
  assert.equal(r.incomplete, 0)
  assert.equal(r.nEdges, 6)
  assert.ok(r.tail > 0)
})
const nano = 1798214516392728800n
const ot = (a, b, id, traceId = 't', props = {}) => ({
  traceId,
  spanId: id,
  startTimeUnixNano: String(nano + BigInt(a)),
  endTimeUnixNano: String(nano + BigInt(b)),
  ...props,
})
const batch = (...spans) => JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] })
test('OTLP multi-batch joins, precise nanos, usage and missing deps', () => {
  const [a, b] = parse(
    batch(ot(0, 100, 'A'), ot(30, 31, 'A', 'x')) +
      '\n' +
      batch(
        ot(1, 41, 'B', 't', {
          parentSpanId: 'A',
          attributes: [{ key: 'gen_ai.usage.input_tokens', value: { intValue: '99' } }],
          status: { code: 2 },
        }),
      ),
  )
  assert.equal(a.spans[0].start, 1e-6)
  assert.ok(Math.abs(a.total - 1e-4) < 1e-15)
  assert.equal(b.total, 1e-6)
  assert.equal(a.nEdges, 0)
  assert.equal(a.incomplete, 1)
  assert.equal(a.tokens, 99)
  assert.equal(a.errors, 1)
})
test('OTLP invalid parent chains and timestamps', () => {
  assert.throws(() => parse(batch(ot(0, 3, 'A', 't', { parentSpanId: 'A' }))))
  assert.throws(() => parse(batch(ot(10, 3, 'A'))))
  assert.throws(() => parse(batch(ot(0, 3, 'A', 't', { startTimeUnixNano: 123 }))))
})
test('random DAGs against independent path enumeration', () => {
  let seed = 1234
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
  for (let k = 0; k < 250; k++) {
    const spans = [],
      base = [],
      paths = []
    for (let i = 0; i < 10; i++) {
      const p = spans.map((_, j) => j).filter(() => rand() < 0.29)
      const wait = Math.floor(rand() * 12),
        d = 1 + Math.floor(rand() * 100)
      const start = wait + Math.max(0, ...p.map((j) => base[j]))
      spans.push(s('n' + i, start, d, ...p.map((j) => 'n' + j)))
      base.push(start + d)
      paths.push(
        (p.length ? p.flatMap((j) => paths[j]) : [{ ids: [], w: 0 }]).map((x) => ({
          ids: [...x.ids, i],
          w: x.w + wait,
        })),
      )
    }
    const r = make(...spans),
      save = rank(r)
    for (let i = 0; i < 10; i++) {
      const ref = Math.max(
        ...paths
          .flat()
          .map((x) => x.ids.reduce((n, id) => n + spans[id].duration * (id === i ? 0.5 : 1), x.w)),
      )
      assert.equal(cut(r, i).total, ref)
      assert.equal(save.find((x) => x.i === i).saved, r.total - ref)
    }
  }
})
test('recorder tracks async waits without payloads', async () => {
  const { step, snapshot } = recorder()
  step('input', 'task', [], () => 42)
  const last = step('answer', 'model', ['input'], ([x], usage) => {
    usage(5, 9)
    return x + 1
  })
  assert.throws(snapshot)
  assert.equal(await last, 43)
  assert.equal(analyze(snapshot()).tokens, 14)
  assert.throws(() => step('input', 'task', [], () => 0))
  await assert.rejects(
    step('fail', 'agent', [], () => {
      throw Error('secret')
    }),
  )
  assert.equal(analyze(snapshot()).errors, 1)
  assert.ok(!JSON.stringify(snapshot()).includes('secret'))
})
test('budget gates and failure codes', () => {
  const cli = (...args) => spawnSync(process.execPath, ['cli.mjs', ...args], { encoding: 'utf8' })
  assert.equal(cli('examples/review.json', '--max-ms', '12800').status, 0)
  assert.equal(cli('examples/review.json', '--max-ms', '12799').status, 1)
  assert.equal(cli('examples/measured.json', '--max-tokens', '2000').status, 1)
  assert.equal(cli('examples/compact.json', '--baseline', 'examples/review.json', '--json').status, 0)
  assert.equal(cli('examples/review.json', '--max-ms', 'bad').status, 2)
})
test('pair search catches tied branches and agrees with exhaustive ranking', () => {
  const r = make(s('left', 0, 150), s('right', 0, 150), s('small', 0, 20))
  assert.equal(rank(r)[0].saved, 0)
  assert.deepEqual(pairs(r)[0], { i: 1, j: 0, saved: 75, interaction: 75 })
  for (const run of [review, compact, r]) {
    const possible = run.spans.flatMap((x) =>
      run.spans.filter((y) => y.i < x.i).map((y) => cut(run, x.i, y.i).saved),
    )
    assert.equal(pairs(run)[0].saved, Math.max(...possible))
  }
  assert.throws(() => pairs(make(...Array.from({ length: 97 }, (_, i) => s(String(i))))))
})
test('near ties cap the saving even at a 100% reduction', () => {
  const r = make(s('a', 0, 100), s('b', 0, 98))
  for (const fraction of [0, 0.01, 0.02, 0.5, 1]) {
    assert.equal(rank(r, fraction)[0].saved, Math.min(100 * fraction, 2))
  }
})
